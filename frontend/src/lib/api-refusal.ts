/** What the API said when it refused a request. It answers `{ error, details? }`; `details` lists every problem when there are several. */
export async function refusalMessage(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: string; details?: string[] } | null;
  if (body?.details?.length) return body.details.join(". ");
  return body?.error || fallback;
}
