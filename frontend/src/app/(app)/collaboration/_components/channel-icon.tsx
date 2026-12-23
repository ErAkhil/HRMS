export function ChannelIcon({ isPrivate }: Readonly<{ isPrivate: boolean }>) {
  if (!isPrivate) return <span aria-hidden="true">#</span>;
  return (
    <svg className="size-4" viewBox="0 0 24 24" fill="none" role="img" aria-label="Private channel">
      <path d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
