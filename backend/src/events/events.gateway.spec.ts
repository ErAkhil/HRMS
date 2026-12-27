import type { Socket } from 'socket.io';
import type { EventsGateway } from './events.gateway';
import { RECONNECT_GRACE_MS } from './call-drop';
import { flush, setup } from './gateway-fakes.test-spec';

describe('socket connections', () => {
  it('puts an active user in the room of their company and their own', async () => {
    const { connect } = setup();
    const { socket } = connect('me');
    await flush();
    expect([...socket.rooms]).toEqual(['org:o1', 'user:me']);
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it.each([undefined, 'bad', 'deleted'])('refuses token %s', async (token) => {
    const { connect } = setup();
    const { socket } = connect(token);
    await flush();
    expect(socket.disconnect).toHaveBeenCalled();
    expect(socket.join).not.toHaveBeenCalled();
  });

  it('refuses a deactivated user, and one whose account cannot be checked', async () => {
    const { accounts, account, connect } = setup();
    accounts.set('me', { orgId: 'o1', isActive: false });
    const inactive = connect('me');
    await flush();
    account.findUnique.mockRejectedValueOnce(new Error('database down'));
    const unchecked = connect('colleague');
    await flush();
    for (const { socket } of [inactive, unchecked]) {
      expect(socket.disconnect).toHaveBeenCalled();
      expect(socket.join).not.toHaveBeenCalled();
    }
  });

  it('refuses a token from before a password change or sign-out, and takes the new one', async () => {
    const { accounts, connect } = setup();
    accounts.set('me', { orgId: 'o1', isActive: true, tokenVersion: 1 });
    const [older, unversioned, current] = [connect('me#0'), connect('me'), connect('me#1')];
    await flush();
    for (const { socket } of [older, unversioned]) {
      expect(socket.disconnect).toHaveBeenCalled();
      expect(socket.join).not.toHaveBeenCalled();
    }
    expect(current.socket.disconnect).not.toHaveBeenCalled();
  });

  it('refuses someone who still has to replace a temporary password', async () => {
    const { accounts, connect } = setup();
    accounts.set('me', { orgId: 'o1', isActive: true, mustChangePassword: true });
    const { socket } = connect('me');
    await flush();
    expect(socket.disconnect).toHaveBeenCalled();
    expect(socket.join).not.toHaveBeenCalled();
  });

  it('honours a channel:join sent before the account lookup finished', async () => {
    const { connect, gateway } = setup();
    const { socket, client } = connect('me');
    await gateway.handleChannelJoin(client, { channelId: 'open' });
    expect(socket.rooms.has('channel:open')).toBe(true);
  });

  it('leaves the channel when join and leave arrive together', async () => {
    const { connect, gateway } = setup();
    const { socket, client } = connect('me');
    await Promise.all([
      gateway.handleChannelJoin(client, { channelId: 'open' }),
      gateway.handleChannelLeave(client, { channelId: 'open' }),
    ]);
    expect(socket.rooms.has('channel:open')).toBe(false);
  });

  it('does not join a channel the user cannot see, or a malformed id', async () => {
    const { connect, gateway, channel } = setup();
    const { socket, client } = connect('me');
    await gateway.handleChannelJoin(client, { channelId: 'secret' });
    channel.findFirst.mockClear();
    await gateway.handleChannelJoin(client, { channelId: { not: '' } as unknown as string });
    await gateway.handleChannelJoin(client, undefined as unknown as { channelId: string });
    expect(channel.findFirst).not.toHaveBeenCalled();
    expect([...socket.rooms]).toEqual(['org:o1', 'user:me']);
  });
});

describe('sign-out', () => {
  it('refuses a socket whose sign-in was signed out', async () => {
    const { revoked, connect } = setup();
    await revoked.revoke('me', 's1');
    const { socket } = connect('me@s1');
    await flush();
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('drops only the sockets of the signed-out sign-in, and remembers the sign-in on each socket', async () => {
    const { revoked, connect } = setup();
    const [signedOut, otherTab, otherSignIn] = [connect('me@s1'), connect('me@s1'), connect('me@s2')];
    await flush();
    expect(signedOut.socket.data).toEqual({ sub: 'me', tv: undefined, sid: 's1' });
    await revoked.revoke('me', 's1');
    await flush();
    expect(signedOut.socket.disconnect).toHaveBeenCalledWith(true);
    expect(otherTab.socket.disconnect).toHaveBeenCalledWith(true);
    expect(otherSignIn.socket.disconnect).not.toHaveBeenCalled();
  });
});

describe('deactivation', () => {
  it('drops sockets with an old token version and keeps the ones with the current one', async () => {
    const { accounts, sessions, connect } = setup();
    const [older, other] = [connect('me#0'), connect('colleague')];
    await flush();
    accounts.set('me', { orgId: 'o1', isActive: true, tokenVersion: 1 });
    sessions.invalidate('me');
    await flush();
    const current = connect('me#1');
    await flush();
    sessions.invalidate('me');
    await flush();
    expect(older.socket.disconnect).toHaveBeenCalled();
    expect(current.socket.disconnect).not.toHaveBeenCalled();
    expect(other.socket.disconnect).not.toHaveBeenCalled();
  });

  it('disconnects every socket of that user and nobody else', async () => {
    const { accounts, sessions, connect } = setup();
    const mine = [connect('me'), connect('me')];
    const other = connect('colleague');
    await flush();
    accounts.set('me', { orgId: 'o1', isActive: false });
    sessions.invalidate('me');
    await flush();
    for (const { socket } of mine) expect(socket.disconnect).toHaveBeenCalled();
    expect(other.socket.disconnect).not.toHaveBeenCalled();
  });

  it('keeps the connection on a role change', async () => {
    const { sessions, connect } = setup();
    const { socket } = connect('me');
    await flush();
    sessions.invalidate('me');
    await flush();
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it('catches a deactivation that lands while the socket is connecting', async () => {
    const { accounts, account, sessions, connect } = setup();
    let finish: (row: unknown) => void = () => undefined;
    account.findUnique.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }) as never);
    const { socket } = connect('me');
    accounts.set('me', { orgId: 'o1', isActive: false });
    sessions.invalidate('me');
    finish({ isActive: true, tokenVersion: 0, mustChangePassword: false, role: 'EMPLOYEE' });
    await flush();
    expect(socket.disconnect).toHaveBeenCalled();
  });

  it('disconnects when the account cannot be rechecked', async () => {
    const { account, sessions, connect } = setup();
    const { socket } = connect('me');
    await flush();
    account.findUnique.mockRejectedValueOnce(new Error('database down'));
    sessions.invalidate('me');
    await flush();
    expect(socket.disconnect).toHaveBeenCalled();
  });
});

describe('ringing in several tabs', () => {
  it('stops in the other tabs of whoever answers or declines', async () => {
    const { connect, gateway, sent } = setup();
    const { client, socket } = connect('me');
    await gateway.handleCallAccepted(client, { callerId: 'colleague' });
    await gateway.handleCallRejected(client, { callerId: 'colleague' });
    expect(socket.broadcast.to).toHaveBeenCalledTimes(2);
    expect(socket.broadcast.to).toHaveBeenCalledWith('user:me');
    expect(sent.filter((s) => s.event === 'call:handled')).toEqual(
      Array(2).fill({ room: 'user:me', event: 'call:handled', payload: { fromId: 'colleague', channelId: null } }),
    );
  });
});

describe('a connection lost during a call', () => {
  beforeEach(() => { jest.useFakeTimers({ doNotFake: ['setImmediate'] }); });
  afterEach(() => { jest.useRealTimers(); });

  async function drop(on: (gateway: EventsGateway, client: Socket) => Promise<void>, stillOpen = false) {
    const { connect, gateway, sent } = setup();
    const { client, socket } = connect('me');
    await on(gateway, client);
    if (stillOpen) { connect('me'); await flush(); }
    sent.length = 0;
    socket.rooms.clear();
    await gateway.handleDisconnect(client);
    expect(sent).toEqual([]);
    jest.advanceTimersByTime(RECONNECT_GRACE_MS);
    await flush();
    return sent;
  }
  const ended = (room: string, channelId?: string) => ({ room, event: 'call:end', payload: { fromId: 'me', lost: true, ...(channelId && { channelId }) } });

  it('ends the call for the person called, and for the caller when the callee goes', async () => {
    expect(await drop((g, c) => g.handleCallInvite(c, { calleeId: 'colleague', type: 'audio' }))).toEqual([ended('user:colleague')]);
    expect(await drop((g, c) => g.handleCallAccepted(c, { callerId: 'colleague' }))).toEqual([ended('user:colleague')]);
  });

  it('stops a channel ringing, or tells only the person who answered', async () => {
    expect(await drop((g, c) => g.handleCallInvite(c, { channelId: 'open', type: 'audio' }))).toEqual([ended('org:o1', 'open')]);
    expect(await drop(async (g, c) => {
      await g.handleCallInvite(c, { channelId: 'open', type: 'audio' });
      await g.handleCallAnswered(c, { channelId: 'open', calleeId: 'colleague' });
    })).toEqual([ended('user:colleague', 'open')]);
  });

  it('says nothing when the person is connected again, the call was over, or there was none', async () => {
    expect(await drop((g, c) => g.handleCallInvite(c, { calleeId: 'colleague', type: 'audio' }), true)).toEqual([]);
    expect(await drop(async (g, c) => {
      await g.handleCallInvite(c, { calleeId: 'colleague', type: 'audio' });
      await g.handleCallEnd(c, { targetId: 'colleague' });
    })).toEqual([]);
    expect(await drop(() => Promise.resolve())).toEqual([]);
  });

  it('says nothing about a call to another company', async () => {
    expect(await drop((g, c) => g.handleCallInvite(c, { calleeId: 'outsider', type: 'audio' }))).toEqual([]);
  });
});

describe('companies below PRO_MAX', () => {
  it('stay connected but cannot join channels or send call signals', async () => {
    const { connect, gateway, sent, plans, directMessage } = setup();
    plans.hasPlan.mockResolvedValue(false);
    const { socket, client } = connect('me');
    const [offer, answer, candidate] = [{} as RTCSessionDescriptionInit, {} as RTCSessionDescriptionInit, {} as RTCIceCandidateInit];
    await gateway.handleChannelJoin(client, { channelId: 'open' });
    for (const target of [{ targetId: 'colleague', calleeId: 'colleague' }, { channelId: 'open' }]) {
      await gateway.handleCallInvite(client, { ...target, type: 'audio' });
      await gateway.handleCallOffer(client, { ...target, offer });
      await gateway.handleCallAnswer(client, { ...target, answer });
      await gateway.handleIceCandidate(client, { ...target, candidate });
      await gateway.handleCallEnd(client, { ...target, conversationId: 'dm1' });
    }
    await gateway.handleCallAccepted(client, { callerId: 'colleague' });
    await gateway.handleCallAnswered(client, { channelId: 'open', calleeId: 'colleague' });
    await gateway.handleCallRejected(client, { callerId: 'colleague', conversationId: 'dm1' });

    expect(plans.hasPlan).toHaveBeenCalledWith('o1', 'PRO_MAX');
    expect(sent).toEqual([]);
    expect(directMessage.create).not.toHaveBeenCalled();
    expect([...socket.rooms]).toEqual(['org:o1', 'user:me']);
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it('checks the plan again for each later message, and shares one check between messages sent together', async () => {
    const { connect, gateway, sent, plans } = setup();
    const { client } = connect('me');
    const send = () => gateway.handleIceCandidate(client, { targetId: 'colleague', candidate: {} });
    await Promise.all([send(), send()]);
    expect(plans.hasPlan).toHaveBeenCalledTimes(1);
    plans.hasPlan.mockResolvedValue(false);
    await send();
    expect(sent).toHaveLength(2);
  });
});
