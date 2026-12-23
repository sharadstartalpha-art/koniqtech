
"use client"

import { deletePartnerLead } from "./actions"

export default function DeleteLeadButton({
  leadId,
}: {
  leadId: string
}) {
  return (
    <form
      action={deletePartnerLead}
      onSubmit={event => {
        if (
          !window.confirm(
            "Are you sure you want to delete this lead? This action cannot be undone."
          )
        ) {
          event.preventDefault()
        }
      }}
    >
      <input type="hidden" name="leadId" value={leadId} />

      <button
        type="submit"
        className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50"
      >
        Delete
      </button>
    </form>
  )
}
