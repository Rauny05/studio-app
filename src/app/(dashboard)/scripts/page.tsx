export const metadata = { title: "Scripts" };

// Scripts is the standalone ScriptBoard app (~/Projects/scriptboard), shown inside RM Studio.
const SCRIPTBOARD_URL = process.env.NEXT_PUBLIC_SCRIPTBOARD_URL ?? "https://scriptboard-self.vercel.app";

export default function ScriptsPage() {
  return (
    <iframe
      className="sb-frame"
      title="ScriptBoard"
      src={SCRIPTBOARD_URL}
      referrerPolicy="strict-origin-when-cross-origin"
      allow="clipboard-read; clipboard-write; fullscreen"
    />
  );
}
