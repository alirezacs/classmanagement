// Convert between absolute instants and wall-clock values in a specific IANA
// timezone. Browsers parse `datetime-local` values in the browser's own zone,
// which is not necessarily the class timezone, so these helpers make the
// conversion explicit.
function dateParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value])) as Record<string, string>;
}

function offsetMinutes(instant: Date, timeZone: string): number {
  const p = dateParts(instant, timeZone);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return (asUtc - instant.getTime()) / 60000;
}

export function instantToZonedInput(value: string, timeZone: string): string {
  const p = dateParts(new Date(value), timeZone);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export function zonedInputToInstant(value: string, timeZone: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) throw new Error("Enter a valid date and time");
  const [, year, month, day, hour, minute, second = "00"] = match;
  const wallMs = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
  const label = `${year}-${month}-${day}T${hour}:${minute}`;
  const candidates = new Set<number>();
  for (let delta = -48 * 60; delta <= 48 * 60; delta += 15) {
    const probe = new Date(wallMs - delta * 60_000);
    const candidate = wallMs - offsetMinutes(probe, timeZone) * 60_000;
    const p = dateParts(new Date(candidate), timeZone);
    if (`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` === label) candidates.add(candidate);
  }
  if (candidates.size === 0) throw new Error(`That local time does not exist in ${timeZone}`);
  if (candidates.size > 1) throw new Error(`That local time is ambiguous in ${timeZone}`);
  return new Date([...candidates][0]!);
}
