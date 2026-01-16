"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Trash2, Shield } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/components/Providers"

export default function UsersPage() {
  const { user } = useAuth()
  const [users, setUsers] = useState<any[]>([])
  const [loadingId, setLoadingId] = useState<string | null>(null)

  const loadUsers = async () => {
    const { data } = await supabase
      .from("users")
      .select("*")
      .order("date_inscription", { ascending: false })

    setUsers(data || [])
  }

  useEffect(() => {
    if (user) loadUsers()
  }, [user])

  const handleDeleteUser = async (id: string) => {
    if (!confirm("Supprimer définitivement cet utilisateur ?")) return

    setLoadingId(id)

    const { error } = await supabase.functions.invoke("delete-user", {
      body: { userId: id },
    })

    setLoadingId(null)

    if (error) {
      alert(error.message)
    } else {
      loadUsers()
    }
  }


  const handleRemoveAdmin = async (id: string) => {
  if (!confirm("Retirer les droits administrateur ?")) return

  const { error } = await supabase.functions.invoke("remove-user-admin", {
    body: { userId: id },
  })

    if (error) {
      alert(error.message)
    } else {
      loadUsers()
    }
  }


  const handleSetAdmin = async (id: string) => {
    if (!confirm("Donner les droits administrateur à cet utilisateur ?")) return

    setLoadingId(id)

    const { error } = await supabase.functions.invoke("set-user-role", {
      body: {
        userId: id,
        role: "admin",
      },
    })

    setLoadingId(null)

    if (error) {
      alert("Erreur : " + error.message)
    } else {
      loadUsers()
    }
  }

  return (
    <div>
      <h2 className="text-2xl font-['Cambria_Math'] text-[#4B4B4B] mb-6">
        Gestion des Utilisateurs
      </h2>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Pseudo
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Rôle
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Inscription
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="bg-white divide-y divide-gray-200">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-6 py-4 text-sm font-medium text-gray-900">
                    {u.pseudo}
                  </td>

                  <td className="px-6 py-4 text-sm">
                    <span
                      className={`px-2 inline-flex text-xs font-semibold rounded-full ${
                        u.role === "admin"
                          ? "bg-red-100 text-red-800"
                          : "bg-green-100 text-green-800"
                      }`}
                    >
                      {u.role}
                    </span>
                  </td>

                  <td className="px-6 py-4 text-sm text-gray-500">
                    {new Date(u.date_inscription).toLocaleDateString("fr-FR")}
                  </td>

                  <td className="px-6 py-4 text-sm font-medium flex gap-2">
                    {/* Donner admin */}
                    {u.role !== "admin" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleSetAdmin(u.id)}
                        disabled={loadingId === u.id}
                        className="border-blue-500 text-blue-500 hover:bg-blue-500 hover:text-white"
                      >
                        <Shield className="w-4 h-4" />
                      </Button>
                    )}

                    {/* Retirer admin */}
                    {u.role === "admin" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRemoveAdmin(u.id)}
                        className="border-yellow-500 text-yellow-600 hover:bg-yellow-500 hover:text-white"
                      >
                        <Shield className="w-4 h-4 rotate-180" />
                      </Button>
                    )}

                    {/* Supprimer */}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleDeleteUser(u.id)}
                      disabled={u.role === "admin"}
                      className="border-red-500 text-red-500 hover:bg-red-500 hover:text-white"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </td>

                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
