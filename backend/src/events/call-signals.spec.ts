import { setup } from './gateway-fakes.test-spec';

describe('call signals', () => {
  const candidate = {} as RTCIceCandidateInit;
  const sdp = {} as RTCSessionDescriptionInit;

  it.each([
    ['another company', { targetId: 'outsider', calleeId: 'outsider', callerId: 'outsider' }],
    ['an unknown user', { targetId: 'nobody', calleeId: 'nobody', callerId: 'nobody' }],
    ['a hidden channel', { channelId: 'secret', callerId: 'nobody' }],
    ['no target', { callerId: '' }],
  ])('sends nothing to %s', async (_name, target) => {
    const { connect, gateway, sent, directMessage } = setup();
    const { client } = connect('me');
    await gateway.handleCallInvite(client, { ...target, type: 'audio' });
    await gateway.handleCallAccepted(client, target);
    await gateway.handleCallAnswered(client, { channelId: 'secret', calleeId: 'colleague' });
    await gateway.handleCallRejected(client, { ...target, conversationId: 'dm1' });
    await gateway.handleCallOffer(client, { ...target, offer: sdp });
    await gateway.handleCallAnswer(client, { ...target, answer: sdp });
    await gateway.handleIceCandidate(client, { ...target, candidate });
    await gateway.handleCallEnd(client, { ...target, conversationId: 'dm1' });
    expect(sent).toEqual([]);
    expect(directMessage.create).not.toHaveBeenCalled();
  });

  it('reaches a colleague, keeps the offer ahead of its candidates and checks the target once', async () => {
    const { connect, gateway, sent, account } = setup();
    const { client } = connect('me');
    await Promise.all([
      gateway.handleCallOffer(client, { targetId: 'colleague', offer: sdp }),
      ...[1, 2, 3].map(() => gateway.handleIceCandidate(client, { targetId: 'colleague', candidate })),
    ]);
    expect(sent.map((s) => s.event)).toEqual(['call:offer', 'call:ice-candidate', 'call:ice-candidate', 'call:ice-candidate']);
    expect(sent[0]).toEqual({ room: 'user:colleague', event: 'call:offer', payload: { offer: {}, fromId: 'me' } });
    expect(account.findFirst).toHaveBeenCalledTimes(1);
  });

  it('checks a refused channel again, since the user may have been added meanwhile', async () => {
    const { connect, gateway, sent, channel } = setup();
    const { client } = connect('me');
    await gateway.handleCallOffer(client, { channelId: 'secret', offer: sdp });
    channel.findFirst.mockResolvedValueOnce({ id: 'secret' } as never);
    await gateway.handleCallOffer(client, { channelId: 'secret', offer: sdp });
    expect(sent).toEqual([{ room: 'channel:secret', event: 'call:offer', payload: { offer: {}, fromId: 'me', channelId: 'secret' } }]);
  });

  it('invites only the members of a private channel', async () => {
    const { connect, gateway, sent } = setup();
    const { client } = connect('me');
    await gateway.handleCallInvite(client, { channelId: 'mine', type: 'video' });
    expect(sent.map((s) => s.room)).toEqual(['user:me', 'user:colleague']);
  });

  it.each([['open', ['org:o1']], ['mine', ['user:me', 'user:colleague']]])('ends a call in channel "%s" for everyone it rang', async (channelId, rooms) => {
    const { connect, gateway, sent } = setup();
    const { client, socket } = connect('me');
    await gateway.handleCallEnd(client, { channelId });
    expect(sent).toEqual(rooms.map((room) => ({ room, event: 'call:end', payload: { fromId: 'me', channelId } })));
    expect(socket.broadcast.to).toHaveBeenCalledWith(rooms);
  });

  it.each([['open', ['org:o1']], ['mine', ['user:me', 'user:colleague']]])('says who answered in channel "%s" to everyone it rang', async (channelId, rooms) => {
    const { connect, gateway, sent } = setup();
    const { client, socket } = connect('me');
    await gateway.handleCallAnswered(client, { channelId, calleeId: 'colleague' });
    expect(sent).toEqual(rooms.map((room) => ({ room, event: 'call:answered', payload: { calleeId: 'colleague', fromId: 'me', channelId } })));
    expect(socket.broadcast.to).toHaveBeenCalledWith(rooms);
  });

  it('tells the caller which channel a decline is about', async () => {
    const { connect, gateway, sent } = setup();
    const { client } = connect('me');
    await gateway.handleCallRejected(client, { callerId: 'colleague', channelId: 'open' });
    await gateway.handleCallRejected(client, { callerId: 'colleague', channelId: 'secret' });
    expect(sent).toEqual([
      { room: 'user:me', event: 'call:handled', payload: { fromId: 'colleague', channelId: 'open' } },
      { room: 'user:colleague', event: 'call:rejected', payload: { calleeId: 'me', channelId: 'open' } },
    ]);
  });

  it.each([{ calleeId: 'colleague' }, { channelId: 'open' }])('names the caller from the database, not from the client: %j', async (target) => {
    const { connect, gateway, sent, employee } = setup();
    const { client } = connect('me');
    const faked = { ...target, type: 'audio' as const, callerName: 'The CEO' };
    await gateway.handleCallInvite(client, faked);
    employee.findFirst.mockResolvedValueOnce(null);
    await gateway.handleCallInvite(client, faked);
    expect(sent.map((s) => s.payload.callerName)).toEqual(['Real Name', 'me']);
  });

  it('refuses an invite that names a conversation of other people', async () => {
    const { connect, gateway, sent } = setup();
    const { client } = connect('me');
    await gateway.handleCallInvite(client, { calleeId: 'colleague', conversationId: 'dm2', type: 'audio' });
    expect(sent).toEqual([]);
    await gateway.handleCallInvite(client, { calleeId: 'colleague', conversationId: 'dm1', type: 'audio' });
    expect(sent).toHaveLength(1);
  });

  it('refuses a decline that names a conversation of other people', async () => {
    const { connect, gateway, sent, directMessage } = setup();
    const { client: caller } = connect('colleague');
    const { client } = connect('me');
    await gateway.handleCallInvite(caller, { calleeId: 'me', conversationId: 'dm1', type: 'audio' });
    sent.length = 0;
    await gateway.handleCallRejected(client, { callerId: 'colleague', conversationId: 'dm2' });
    expect(sent).toEqual([]);
    expect(directMessage.create).not.toHaveBeenCalled();
    await gateway.handleCallRejected(client, { callerId: 'colleague', conversationId: 'dm1' });
    expect(sent.map((s) => s.event)).toEqual(['call:handled', 'call:rejected', 'dm:new', 'dm:new']);
  });

  it('writes a declined call once, as a missed call from the caller', async () => {
    const { connect, gateway, directMessage, calls } = setup();
    const { client: caller } = connect('colleague');
    const { client } = connect('me');
    await gateway.handleCallInvite(caller, { calleeId: 'me', conversationId: 'dm1', type: 'audio' });
    await gateway.handleCallRejected(client, { callerId: 'colleague', conversationId: 'dm1' });
    await gateway.handleCallRejected(client, { callerId: 'colleague', conversationId: 'dm1' });
    expect(directMessage.create).toHaveBeenCalledTimes(1);
    expect(directMessage.create.mock.calls[0][0].data).toMatchObject({ conversationId: 'dm1', senderId: 'colleague' });
    expect(calls[0].status).toBe('REJECTED');
  });

  it('writes nothing for a decline of a call that never rang, so nobody can plant missed calls', async () => {
    const { connect, gateway, sent, directMessage } = setup();
    const { client } = connect('me');
    for (let i = 0; i < 5; i++) await gateway.handleCallRejected(client, { callerId: 'colleague', conversationId: 'dm1' });
    expect(directMessage.create).not.toHaveBeenCalled();
    expect(sent.map((s) => s.event)).not.toContain('dm:new');
  });

  it('does not let the caller decline or answer their own call', async () => {
    const { connect, gateway, directMessage, calls } = setup();
    const { client } = connect('me');
    await gateway.handleCallInvite(client, { calleeId: 'colleague', conversationId: 'dm1', type: 'audio' });
    await gateway.handleCallRejected(client, { callerId: 'me', conversationId: 'dm1' });
    expect(directMessage.create).not.toHaveBeenCalled();
    expect(calls[0].status).toBe('RINGING');
  });

  it('times the call on the server, ignores the client duration, and writes it once', async () => {
    const { connect, gateway, directMessage, calls } = setup();
    const { client: caller } = connect('colleague');
    const { client } = connect('me');
    await gateway.handleCallInvite(caller, { calleeId: 'me', conversationId: 'dm1', type: 'video' });
    await gateway.handleCallAccepted(client, { callerId: 'colleague', conversationId: 'dm1' });
    calls[0].startedAt = new Date(Date.now() - 65_000);
    await gateway.handleCallEnd(client, { targetId: 'colleague', conversationId: 'dm1', duration: 99_999 });
    await gateway.handleCallEnd(caller, { targetId: 'me', conversationId: 'dm1', duration: 99_999 });
    expect(directMessage.create).toHaveBeenCalledTimes(1);
    const stamp = directMessage.create.mock.calls[0][0].data as { senderId: string; content: string };
    expect(stamp.senderId).toBe('colleague');
    expect(JSON.parse(stamp.content)).toMatchObject({ status: 'ended', duration: 65 });
    expect(calls[0].status).toBe('COMPLETED');
  });

  it('writes an unanswered call the caller gave up on as missed', async () => {
    const { connect, gateway, directMessage } = setup();
    const { client } = connect('me');
    await gateway.handleCallInvite(client, { calleeId: 'colleague', conversationId: 'dm1', type: 'audio' });
    await gateway.handleCallEnd(client, { targetId: 'colleague', conversationId: 'dm1', duration: 500 });
    expect(JSON.parse((directMessage.create.mock.calls[0][0].data as { content: string }).content)).toMatchObject({ status: 'missed', duration: 0 });
  });

  it('ends the call but writes nothing into a conversation of other people', async () => {
    const { connect, gateway, sent, directMessage } = setup();
    const { client } = connect('me');
    await gateway.handleCallEnd(client, { targetId: 'colleague', conversationId: 'dm2', duration: 5 });
    expect(sent.map((s) => s.event)).toEqual(['call:end']);
    expect(directMessage.create).not.toHaveBeenCalled();
  });
});

describe('calls nobody ended', () => {
  it('writes a call answered and hung up within a second as a call, not a missed one', async () => {
    const { connect, gateway, directMessage } = setup();
    const { client: caller } = connect('colleague');
    const { client } = connect('me');
    await gateway.handleCallInvite(caller, { calleeId: 'me', conversationId: 'dm1', type: 'audio' });
    await gateway.handleCallAccepted(client, { callerId: 'colleague', conversationId: 'dm1' });
    await gateway.handleCallEnd(client, { targetId: 'colleague', conversationId: 'dm1' });
    expect(JSON.parse((directMessage.create.mock.calls[0][0].data as { content: string }).content)).toMatchObject({ status: 'ended', duration: 0 });
  });

  it('closes stale calls of the two people when a new one starts', async () => {
    const { connect, gateway, calls } = setup();
    const { client: caller } = connect('colleague');
    const { client } = connect('me');
    await gateway.handleCallInvite(caller, { calleeId: 'me', conversationId: 'dm1', type: 'audio' });
    await gateway.handleCallInvite(client, { calleeId: 'colleague', conversationId: 'dm1', type: 'audio' });
    await gateway.handleCallAccepted(caller, { callerId: 'me', conversationId: 'dm1' });
    calls[0].createdAt = new Date(Date.now() - 3 * 60_000);
    calls[1].startedAt = new Date(Date.now() - 13 * 3_600_000);
    await gateway.handleCallInvite(caller, { calleeId: 'me', conversationId: 'dm1', type: 'video' });
    expect(calls.map((c) => c.status)).toEqual(['MISSED', 'COMPLETED', 'RINGING']);
    expect(calls[1]).toMatchObject({ durationSeconds: 12 * 3600 });
  });

  it('does not answer a call that rang longer than the ring window', async () => {
    const { connect, gateway, calls, directMessage } = setup();
    const { client: caller } = connect('colleague');
    const { client } = connect('me');
    await gateway.handleCallInvite(caller, { calleeId: 'me', conversationId: 'dm1', type: 'audio' });
    calls[0].createdAt = new Date(Date.now() - 3 * 60_000);
    await gateway.handleCallRejected(client, { callerId: 'colleague', conversationId: 'dm1' });
    expect(directMessage.create).not.toHaveBeenCalled();
  });
});
