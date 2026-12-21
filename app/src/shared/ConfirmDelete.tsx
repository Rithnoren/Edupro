"use client";

export default function ConfirmDelete({
  action,
  label,
}: {
  action: () => void | Promise<void>;
  label: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Delete ${label}? This cannot be undone.`)) e.preventDefault();
      }}
    >
      <button
        aria-label={`Delete ${label}`}
        className="size-7 rounded-full bg-lamaPurple text-xs flex items-center justify-center hover:brightness-95 cursor-pointer"
      >
        🗑
      </button>
    </form>
  );
}
