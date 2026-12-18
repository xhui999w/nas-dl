"use client";

export function formatTaskDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}`;
}

export function TaskDate({ value }: { value?: string | null }) {
  const text = formatTaskDate(value);
  if (!text) return null;
  return (
    <time
      className="tabular"
      dateTime={value || undefined}
      style={{ display: "block", marginTop: 4, color: "var(--text-tertiary)", fontSize: 12 }}
    >
      {text}
    </time>
  );
}
