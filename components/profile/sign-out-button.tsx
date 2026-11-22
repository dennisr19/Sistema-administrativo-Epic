"use client"

import { IconLogout } from "@tabler/icons-react"
import { useActionState } from "react"

import { signOutAction } from "@/app/(app)/perfil/actions"
import { Button } from "@/components/ui/button"
import { discardAllDrafts } from "@/lib/reservation-drafts"

export function SignOutButton() {
  const [, action, pending] = useActionState(async () => {
    // Lo que se estaba escribiendo no debe quedar para la próxima cuenta.
    discardAllDrafts()
    await signOutAction()
  }, null)

  return (
    <form action={action}>
      <Button type="submit" variant="outline" size="lg" className="gap-2" disabled={pending}>
        <IconLogout className="size-[18px]" />
        {pending ? "Cerrando" : "Cerrar sesión"}
      </Button>
    </form>
  )
}
