export function formatRelativeTime(value: string | null, now = Date.now()) {
  if (!value) return "Never";
  const date = new Date(value);
  const diffMinutes = Math.floor((now - date.getTime()) / 60_000);
  if (diffMinutes < 1) return "Just now";
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function RelativeTime({ value }: Readonly<{ value: string | null }>) {
  return (
    // Server render and hydration happen at different instants and can straddle a minute boundary.
    <time dateTime={value ?? undefined} title={value ? new Date(value).toLocaleString() : undefined} suppressHydrationWarning>
      {formatRelativeTime(value)}
    </time>
  );
}
