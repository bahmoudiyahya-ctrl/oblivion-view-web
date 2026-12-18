export default function Pill({ text, cls = '' }: { text: string; cls?: string }) {
  return <span className={`pill ${cls}`}>{text}</span>;
}
