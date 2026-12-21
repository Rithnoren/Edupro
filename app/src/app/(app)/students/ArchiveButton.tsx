"use client";

export default function ArchiveButton({ action, archived, studentId }: { action: () => Promise<void>; archived: boolean; studentId: string }) {
  const label = archived ? "Restore student" : "Archive student";
  return <form action={action} onSubmit={(event) => {
    if (!confirm(archived ? "Restore this student to the active roster?" : "Archive this student and disable their login? Their records will be preserved.")) event.preventDefault();
  }}>
    <button name={`${archived ? "restore" : "archive"}-${studentId}`} className="btn-secondary text-xs" aria-label={label}>{archived ? "Restore" : "Archive"}</button>
  </form>;
}
