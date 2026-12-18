"use client"

import React, { useState } from "react"
import { Eye, EyeOff, Shield, Loader2, CheckCircle2 } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { login as loginService, confirmLoginMfa, type AuthResponse } from "@/services/authService"
import { useAuth } from "@/context/AuthContext"
import { useToast } from "@/hooks/use-toast"
import SsoLoginCard from "@/components/auth/SsoLoginCard"
import { useSsoEnabled } from "@/lib/ssoClient"

export default function LoginPage() {
  const router = useRouter()
  const { login } = useAuth()
  const sso = useSsoEnabled()
  const { toast } = useToast()
  const [showPassword, setShowPassword] = useState(false)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  // Some Kernel accounts require a second step: an emailed one-time code.
  // See services/authService.ts (MfaChallenge) and RemindContexte.md.
  const [mfaChallenge, setMfaChallenge] = useState<{ mfaToken: string; channel: string } | null>(null)
  const [otpCode, setOtpCode] = useState("")

  const completeLogin = (response: AuthResponse) => {
    setSuccess(true)
    setMfaChallenge(null)
    login(response)
    setTimeout(() => {
      if (response.userType === 'ADMIN') {
        router.replace('/admin')
      } else if (response.userType === 'CLIENT') {
        router.replace('/client')
      } else if (response.userType === 'LIVREUR') {
        router.replace('/livreur')
      } else {
        // Kernel account authenticated, but no GOFP business profile (no
        // userType) exists for it yet — e.g. created directly via Yowauth,
        // never onboarded on a TiiBnTick platform. Nothing to redirect to.
        setLoginError(
          "Connexion réussie, mais ce compte n'a pas encore de profil métier Point Relais (aucun rôle assigné). Un onboarding est nécessaire avant d'accéder à un espace.",
        )
      }
    }, 1000)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    e.stopPropagation()

    if (!email || !password) {
      toast({
        title: "Champs requis",
        description: "Veuillez remplir tous les champs.",
        variant: "destructive"
      })
      return
    }

    setIsLoading(true)
    setLoginError(null)
    try {
      const response = await loginService(email, password)
      if ("mfaRequired" in response && response.mfaRequired) {
        setMfaChallenge({ mfaToken: response.mfaToken, channel: response.channel })
        toast({
          title: "Code de vérification requis",
          description: `Un code vous a été envoyé par ${response.channel === "EMAIL" ? "email" : response.channel}.`,
        })
        return
      }
      completeLogin(response)
    } catch (err: any) {
      const message = err.message || "Email ou mot de passe incorrect."
      setLoginError(message)
      toast({
        title: "Échec de connexion",
        description: message,
        variant: "destructive"
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!mfaChallenge || !otpCode) return

    setIsLoading(true)
    setLoginError(null)
    try {
      const response = await confirmLoginMfa(mfaChallenge.mfaToken, otpCode)
      completeLogin(response)
    } catch (err: any) {
      const message = err.message || "Code de vérification invalide ou expiré."
      setLoginError(message)
      toast({
        title: "Échec de la vérification",
        description: message,
        variant: "destructive"
      })
    } finally {
      setIsLoading(false)
    }
  }

  // Connexion unifiée Yowyob configurée : le formulaire de mot de passe est fermé. Tant qu'on ne sait pas, on attend.
  if (sso === null) return <div className="min-h-screen bg-[#f5f0e6]" aria-busy="true" />
  if (sso) return <SsoLoginCard />

  return (
    <div className="min-h-screen bg-[#f5f0e6] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm p-8">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-[#1e2a4a] mb-2">Connexion</h1>
          <p className="text-[#5a6b8a]">Accédez à votre espace de gestion</p>
        </div>

        {/* Success Message */}
        {success && (
          <div className="mb-6 p-4 bg-green-50 border border-green-100 text-green-600 rounded-lg flex items-center gap-3 animate-pulse">
            <CheckCircle2 className="shrink-0" size={20} />
            <p className="text-sm font-medium">Authentification réussie !</p>
          </div>
        )}

        {/* MFA Form */}
        {success ? (
          loginError && (
            <div className="p-4 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg flex items-start gap-3">
              <svg className="w-5 h-5 mt-0.5 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <p className="text-sm font-medium">{loginError}</p>
            </div>
          )
        ) : mfaChallenge ? (
        <form onSubmit={handleMfaSubmit} className="space-y-5">
          {loginError && (
            <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-3">
              <svg className="w-5 h-5 mt-0.5 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <p className="text-sm font-medium">{loginError}</p>
            </div>
          )}
          <div>
            <label htmlFor="otp" className="block text-sm font-medium text-[#1e2a4a] mb-2">
              Code de vérification
            </label>
            <input
              type="text"
              id="otp"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent transition-all"
              required
              disabled={isLoading}
              autoFocus
            />
          </div>
          <button
            type="submit"
            disabled={isLoading || success}
            className="w-full bg-orange-600 hover:bg-orange-700 text-white font-semibold py-3.5 rounded-lg transition-colors mt-2 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Vérification...
              </>
            ) : (
              "Valider le code"
            )}
          </button>
        </form>
        ) : (
        /* Form */
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Inline Error Banner */}
          {loginError && (
            <div className="p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-start gap-3">
              <svg className="w-5 h-5 mt-0.5 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <p className="text-sm font-medium">{loginError}</p>
            </div>
          )}
          {/* Email Field */}
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-[#1e2a4a] mb-2"
            >
              Adresse email
            </label>
            <input
              type="email"
              id="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent transition-all"
              required
              disabled={isLoading}
            />
          </div>

          {/* Password Field */}
          <div>
            <label
              htmlFor="password"
              className="block text-sm font-medium text-[#1e2a4a] mb-2"
            >
              Mot de passe
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent transition-all pr-12"
                required
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={(e) => {e.preventDefault(); setShowPassword(!showPassword)}}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-orange-500 hover:text-orange-600 transition-colors"
                aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              >
                {showPassword ? <Eye size={20} /> : <EyeOff size={20} />}
              </button>
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading || success}
            className="w-full bg-orange-600 hover:bg-orange-700 text-white font-semibold py-3.5 rounded-lg transition-colors mt-2 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Connexion en cours...
              </>
            ) : (
              "Se connecter"
            )}
          </button>
        </form>
        )}

        {/* Divider */}
        <div className="flex items-center my-6">
          <div className="flex-1 border-t border-gray-200"></div>
          <span className="px-4 text-sm text-gray-500">Pas encore de compte ?</span>
          <div className="flex-1 border-t border-gray-200"></div>
        </div>

        {/* Create Account Button */}
        <Link
          href="/inscription"
          className="w-full border border-gray-300 text-[#1e2a4a] font-medium py-3.5 rounded-lg hover:bg-gray-50 transition-colors block text-center"
        >
          Créer un compte
        </Link>

        {/* Security Notice */}
        <div className="flex items-center justify-center gap-2 mt-6 text-gray-400 text-sm">
          <Shield size={16} />
          <span>Connexion sécurisée</span>
        </div>
      </div>
    </div>
  )
}
