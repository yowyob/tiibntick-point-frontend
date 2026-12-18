'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

import { AppLauncher } from '@/components/shell/AppLauncher'
const MapLeaflet = dynamic(() => import('@/components/MapLeaflet'), {
  ssr: false,
  loading: () => <div className="w-full h-64 bg-gray-100 animate-pulse rounded-xl" />
});
import {
  MapPin,
  Clock,
  CheckCircle2,
  ArrowRight,
  Star,
  Menu,
  X,
  Package,
  Megaphone,
  Truck,
  Bell,
  Home,
  MessageSquare,
  User,
  Calendar,
  MapPin as MapPinIcon,
  LogOut,
  DollarSign,
  MapIcon,
  Plus
} from 'lucide-react'
import { withAuth } from '@/components/hoc/withAuth'
import { useAuth } from '@/context/AuthContext'
import { useEffect, useCallback } from 'react'
import {
  getAnnouncementByClientId,
  deleteAnnouncement,
  publishAnnouncement,
  updateAnnouncement,
  getSubscriptions,
  assignDeliveryPerson,
  AnnouncementResponseDTO,
  SubscriptionResponseDTO
} from '@/services/announcementService'
import { useToast } from '@/hooks/use-toast'
import { Loader2 } from 'lucide-react'
import { getRoute } from '@/services/routing'
import { acceptDeliverRequest } from "@/services/deliveryFrontendService";

function ClientLanding() {
  const router = useRouter()
  const { user, logout } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [trackingNumber, setTrackingNumber] = useState('')
  const [activeTab, setActiveTab] = useState('accueil')
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<any>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [myAnnouncements, setMyAnnouncements] = useState<AnnouncementResponseDTO[]>([])
  const [route, setRoute] = useState<any>(null)
  const { toast } = useToast(); // Add this line right after const router = useRouter()

  // Réponses tab state
  const [responsesAnnouncements, setResponsesAnnouncements] = useState<AnnouncementResponseDTO[]>([])
  const [responsesLoading, setResponsesLoading] = useState(false)
  const [selectedResponseAnnouncement, setSelectedResponseAnnouncement] = useState<AnnouncementResponseDTO | null>(null)
  const [subscriptions, setSubscriptions] = useState<SubscriptionResponseDTO[]>([])
  const [subscriptionsLoading, setSubscriptionsLoading] = useState(false)
  const [subscriptionsDialogOpen, setSubscriptionsDialogOpen] = useState(false)
  const [assigningId, setAssigningId] = useState<string | null>(null)

  const fetchAnnouncements = useCallback(async () => {
    if (!user?.clientId) return
    setLoading(true)
    try {
      const data = await getAnnouncementByClientId(user.clientId)
      setMyAnnouncements(data)
    } catch (error) {
      toast({ description: 'Erreur lors du chargement de vos annonces', variant: 'destructive' });
    } finally {
      setLoading(false)
    }
  }, [user?.clientId])

  useEffect(() => {
    if (activeTab === 'annonces') {
      fetchAnnouncements()
    }
    if (activeTab === 'reponses') {
      fetchResponsesAnnouncements()
    }
  }, [activeTab, fetchAnnouncements])

  useEffect(() => {
    // Subscribe on both user.id and user.clientId so notifications reach the client regardless of identifier used by backend
    const ids: string[] = [];
    if (user?.id) ids.push(user.id);
    if (user?.clientId && user.clientId !== user.id) ids.push(user.clientId);
    if (ids.length === 0) return;

    const sources: EventSource[] = [];

    const handleMessage = (event: MessageEvent) => {
      try {
        const matchingEvent = JSON.parse(event.data);
        if (!matchingEvent || !matchingEvent.type) return;

        if (matchingEvent.type === "DELIVER_REQUEST") {
          toast({
            title: "Nouvelle réponse",
            description: "Un livreur a postulé à l'une de vos annonces. Consultez l'onglet Réponses.",
          });

          // If the notification contains the request object, update local subscriptions state
          const req = matchingEvent.request;
          if (req && subscriptionsDialogOpen && selectedResponseAnnouncement?.id === req.deliveryId) {
            const mapped = {
              subscriptionId: req.id,
              deliveryPersonId: req.deliverId,
              firstName: "Livreur",
              lastName: req.deliverId?.substring?.(0, 6) || "",
              phone: "699000000",
              email: "livreur@platform.com",
              rating: 4.8,
            } as SubscriptionResponseDTO;
            setSubscriptions((prev) => [mapped, ...prev]);
          }

          // Refresh listings for the Reponses tab
          fetchResponsesAnnouncements();
        }

        if (matchingEvent.type === "REQUEST_ACCEPTED") {
          toast({
            title: "Livreur assigné",
            description:
              "Votre commande a été acceptée et assignée à un livreur.",
          });
          fetchAnnouncements();
        }
      } catch (err) {
        console.error("Error parsing SSE event:", err);
      }
    };

    for (const id of ids) {
      const es = new EventSource(`/api/notifications/stream/${id}`);
      es.onmessage = handleMessage;
      es.onerror = () => es.close();
      sources.push(es);
    }

    return () => {
      for (const s of sources) s.close();
    };
  }, [user?.id, user?.clientId, fetchAnnouncements]);

  const fetchResponsesAnnouncements = async () => {
    if (!user?.clientId) return
    setResponsesLoading(true)
    try {
      const data = await getAnnouncementByClientId(user.clientId)
      setResponsesAnnouncements(data)
    } catch (error) {
      toast({ description: 'Erreur lors du chargement des annonces', variant: 'destructive' });
    } finally {
      setResponsesLoading(false)
    }
  }

  const handleViewSubscriptions = async (announcement: AnnouncementResponseDTO) => {
    setSelectedResponseAnnouncement(announcement)
    setSubscriptionsDialogOpen(true)
    setSubscriptionsLoading(true)
    try {
      const subs = await getSubscriptions(announcement.id)
      setSubscriptions(subs)
    } catch (error) {
      toast({ description: 'Erreur lors du chargement des souscriptions', variant: 'destructive' });
      setSubscriptions([])
    } finally {
      setSubscriptionsLoading(false)
    }
  }


const handleAssignDeliveryPerson = async (requestId: string) => {
  try {
    await acceptDeliverRequest(requestId);
    toast({ description: "Livreur assigné avec succès !" });
  } catch (e) {
    toast({ description: "Erreur", variant: "destructive" });
  }
};

  useEffect(() => {
    const fetchRoute = async () => {
      if (
        selectedAnnouncement?.pickupAddress?.latitude &&
        selectedAnnouncement?.pickupAddress?.longitude &&
        selectedAnnouncement?.deliveryAddress?.latitude &&
        selectedAnnouncement?.deliveryAddress?.longitude
      ) {
        try {
          const routeData = await getRoute(
            selectedAnnouncement.pickupAddress.latitude,
            selectedAnnouncement.pickupAddress.longitude,
            selectedAnnouncement.deliveryAddress.latitude,
            selectedAnnouncement.deliveryAddress.longitude,
            selectedAnnouncement.transportMethod || 'driving'
          );
          setRoute(routeData);
        } catch (error) {
          console.error('Error fetching route:', error);
          setRoute(null);
        }
      } else {
        setRoute(null);
      }
    };
    fetchRoute();
  }, [selectedAnnouncement]);

  // Fonction pour publier une annonce
  const handlePublishAnnouncement = async (id: string) => {
    try {
      await publishAnnouncement(id)
      toast({ description: 'Annonce publiée avec succès' });
      fetchAnnouncements()
    } catch (error) {
      toast({ description: 'Erreur lors de la publication', variant: 'destructive' });
    }
  }

  // State pour la boîte de dialogue de suppression
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [announcementToDelete, setAnnouncementToDelete] = useState<string | null>(null)

  // Fonction pour demander la suppression (ouvre la modale)
  const confirmDelete = (id: string) => {
    setAnnouncementToDelete(id)
    setDeleteDialogOpen(true)
  }

  // Fonction pour exécuter la suppression après confirmation
  const executeDelete = async () => {
    if (!announcementToDelete) return

    try {
      await deleteAnnouncement(announcementToDelete)
      toast({ description: 'Annonce supprimée avec succès' });
      setMyAnnouncements((prev) => prev.filter((ann) => ann.id !== announcementToDelete))
    } catch (error) {
      toast({ description: 'Erreur lors de la suppression', variant: 'destructive' });
    } finally {
      setDeleteDialogOpen(false)
      setAnnouncementToDelete(null)
    }
  }

  // Fonction pour mettre à jour une annonce
  const handleUpdateAnnouncement = async (updatedFields: any) => {
    if (!selectedAnnouncement) return;
    try {
      const payload = {
        clientId: selectedAnnouncement.clientId,
        title: selectedAnnouncement.title,
        description: selectedAnnouncement.description,
        recipientFirstName: selectedAnnouncement.recipientFirstName,
        recipientLastName: selectedAnnouncement.recipientLastName,
        recipientEmail: selectedAnnouncement.recipientEmail,
        recipientPhone: selectedAnnouncement.recipientPhone,
        shipperFirstName: selectedAnnouncement.shipperFirstName,
        shipperLastName: selectedAnnouncement.shipperLastName,
        shipperEmail: selectedAnnouncement.shipperEmail,
        shipperPhone: selectedAnnouncement.shipperPhone,
        amount: updatedFields.amount ?? selectedAnnouncement.amount,
        signatureUrl: selectedAnnouncement.signatureUrl,
        paymentMethod: selectedAnnouncement.paymentMethod,
        transportMethod: selectedAnnouncement.transportMethod,
        distance: selectedAnnouncement.distance,
        duration: selectedAnnouncement.duration,
        pickupAddress: selectedAnnouncement.pickupAddress,
        deliveryAddress: selectedAnnouncement.deliveryAddress,
        packet: {
          ...selectedAnnouncement.packet,
          ...updatedFields.packet,
        },
      };
      const updated = await updateAnnouncement(selectedAnnouncement.id, payload);
      setMyAnnouncements((prev) =>
        prev.map((ann) => (ann.id === updated.id ? updated : ann))
      );
      setSelectedAnnouncement(updated);
      setIsEditing(false);
      toast({ description: 'Annonce mise à jour avec succès' });
    } catch (error) {
      toast({ description: 'Erreur lors de la mise à jour de l\'annonce', variant: 'destructive' });
    }
  };



  // Client info from context
  const clientInfo = {
    firstName: user?.firstName || 'Client',
    lastName: user?.lastName || '',
    rating: user?.rating || 4.6,
    totalOrders: user?.totalDeliveries || 0
  }

  const steps = [
    {
      number: '01',
      title: 'Publiez',
      description: 'Décrivez votre besoin et publiez votre annonce gratuite'
    },
    {
      number: '02',
      title: 'Choisissez',
      description: 'Comparez les profils, prix et avis des livreurs'
    },
    {
      number: '03',
      title: 'Livraison',
      description: 'Suivez en temps réel et recevez à votre porte'
    },
  ]

  return (
    <div className="min-h-screen flex flex-col bg-white">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-gray-100 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 bg-gradient-to-br from-orange-500 to-amber-500 rounded-xl flex items-center justify-center shadow-lg">
                <Package className="w-6 h-6 text-white" />
              </div>
              <h1 className="text-xl font-bold text-gray-900">
                TiiB<span className="text-amber-500">n</span>Tick
              </h1>
            </div>

            {/* Desktop Navigation */}
            <nav className="hidden md:flex items-center gap-1">
              <Button variant="ghost" className="text-gray-400 cursor-not-allowed opacity-50 font-medium" disabled>
                Tarifs
              </Button>
              <Button variant="ghost" className="text-gray-400 cursor-not-allowed opacity-50 font-medium" disabled>
                Comment ça marche
              </Button>
              <AppLauncher />
              <Button variant="ghost" size="icon" onClick={logout} className="text-red-500 hover:text-red-600 hover:bg-red-50">
                <LogOut className="w-5 h-5" />
              </Button>
              <Button onClick={() => router.push('/expedition')} className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-medium shadow-md">
                <MapPin className="w-4 h-4 mr-2" />
                Commander
              </Button>
            </nav>

            {/* Mobile Menu */}
            <div className="md:hidden flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                className="text-gray-400 relative opacity-50 cursor-not-allowed"
                disabled
              >
                <Bell className="w-6 h-6" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="text-gray-700"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              >
                {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </Button>
            </div>
          </div>

          {/* Mobile Menu Dropdown */}
          {mobileMenuOpen && (
            <nav className="md:hidden border-t border-gray-100 bg-white py-4 space-y-2">
              <div className="flex items-center gap-2 px-4 py-2 bg-orange-50 rounded-lg cursor-pointer hover:bg-orange-100 transition-colors"
                onClick={() => router.push('/client/profil')}>
                <div className="w-8 h-8 bg-gradient-to-br from-orange-500 to-amber-500 rounded-full flex items-center justify-center">
                  <User className="w-4 h-4 text-white" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900">{clientInfo.lastName} {clientInfo.firstName}</p>
                  <div className="flex items-center gap-1">
                    <Star className="w-3 h-3 text-yellow-500 fill-current" />
                    <span className="text-xs text-gray-600">{clientInfo.rating}</span>
                  </div>
                </div>
              </div>
              <Button variant="ghost" className="w-full justify-start opacity-50 cursor-not-allowed" disabled>
                <MapPinIcon className="w-4 h-4 mr-2" />
                Mes adresses
              </Button>
              <Button variant="ghost" className="w-full justify-start opacity-50 cursor-not-allowed" disabled>
                <Calendar className="w-4 h-4 mr-2" />
                Historique des livraisons
              </Button>
              <Button variant="ghost" className="w-full justify-start text-red-600" onClick={logout}>
                <LogOut className="w-4 h-4 mr-2" />
                Déconnexion
              </Button>
            </nav>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {/* Announcements Section */}
        {activeTab === 'annonces' && (
          <section className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8 bg-white min-h-[60vh]">
            <div className="max-w-7xl mx-auto">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-20">
                  <Loader2 className="w-10 h-10 text-orange-500 animate-spin mb-4" />
                  <p className="text-gray-500">Chargement de vos annonces...</p>
                </div>
              ) : myAnnouncements.length > 0 ? (
                <>
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-2xl font-bold text-gray-900">Mes Annonces</h2>
                    <Button
                      className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-semibold"
                      onClick={() => router.push('/expedition')}
                    >
                      <Plus className="w-5 h-5 mr-2" />
                      Ajouter une annonce
                    </Button>
                  </div>
                  <div className="grid lg:grid-cols-2 gap-4">
                    {myAnnouncements.map((announcement: AnnouncementResponseDTO) => (
                      <Card key={announcement.id} className="bg-white border border-gray-200 shadow-md hover:shadow-lg transition-shadow rounded-xl">
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between">
                            <div className="space-y-1">
                              <CardTitle className="text-xs break-all pr-2">{announcement.id}</CardTitle>
                            </div>
                            <Badge variant={announcement.status === 'ASSIGNED' ? 'default' : announcement.status === 'PUBLISHED' ? "default" : "secondary"}
                              className={announcement.status === 'ASSIGNED' ? "bg-green-100 text-green-700 border-green-300" : announcement.status === 'PUBLISHED' ? "bg-green-100 text-green-700 border-green-300" : "bg-red-100 text-red-700 border-red-300"}
                            >
                              {announcement.status === 'ASSIGNED' ? (
                                <><CheckCircle2 className="w-3 h-3 mr-1" /> Assignée</>
                              ) : announcement.status === 'PUBLISHED' ? "Publiée" : "Non publiée"}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <div className="flex items-start gap-2">
                            <MapPin className="w-4 h-4 text-gray-500 mt-0.5 flex-shrink-0" />
                            <div className="space-y-2 flex-1">
                              <div className="flex items-center gap-2">
                                <div className="w-2 h-2 bg-green-500 rounded-full" />
                                <p className="text-sm text-gray-700">
                                  <span className="font-medium">Retrait:</span> {announcement.pickupAddress?.street || announcement.pickupAddress?.description || announcement.pickupAddress?.district}, {announcement.pickupAddress?.city}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="w-2 h-2 bg-red-500 rounded-full" />
                                <p className="text-sm text-gray-700">
                                  <span className="font-medium">Livraison:</span> {announcement.deliveryAddress?.street || announcement.deliveryAddress?.description || announcement.deliveryAddress?.district}, {announcement.deliveryAddress?.city}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-sm text-gray-600 pt-2 border-t">
                            <div className="flex items-center gap-2">
                              <MapIcon className="w-4 h-4" />
                              <span>{announcement.distance ?? '--'} km</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Clock className="w-4 h-4" />
                              <span>{announcement.duration ? Math.round(announcement.duration) : '--'} min</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <DollarSign className="w-4 h-4 text-green-600" />
                              <span className="font-semibold text-green-600">{announcement.amount?.toLocaleString() || 0} FCFA</span>
                            </div>
                          </div>

                          <div className="flex gap-2 pt-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="flex-1 border-orange-500 text-orange-600 hover:bg-orange-50 hover:text-orange-700"
                              onClick={() => { setSelectedAnnouncement(announcement); setDetailsOpen(true) }}
                            >
                              Voir Détails
                            </Button>
                            {announcement.status !== 'ASSIGNED' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="flex-1 border-red-500 text-red-600 hover:bg-red-50"
                                onClick={() => confirmDelete(announcement.id)}
                              >
                                Supprimer
                              </Button>
                            )}
                            {announcement.status !== 'PUBLISHED' && announcement.status !== 'ASSIGNED' && (
                              <Button
                                size="sm"
                                className="flex-1 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600"
                                onClick={() => handlePublishAnnouncement(announcement.id)}
                              >
                                Publier
                              </Button>
                            )}
                          </div>

                          {/* Show assigned delivery person info */}
                          {announcement.status === 'ASSIGNED' && announcement.assignedDeliveryPersonFirstName && (
                            <div className="mt-3 p-3 bg-green-50 rounded-lg border border-green-200">
                              <div className="flex items-center gap-2 mb-1">
                                <CheckCircle2 className="w-4 h-4 text-green-600" />
                                <span className="text-sm font-semibold text-green-700">Livreur assigné</span>
                              </div>
                              <p className="text-sm text-gray-700">
                                {announcement.assignedDeliveryPersonFirstName} {announcement.assignedDeliveryPersonLastName}
                              </p>
                              <p className="text-xs text-gray-500">{announcement.assignedDeliveryPersonPhone}</p>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 bg-gray-50 rounded-2xl border-2 border-dashed border-gray-200">
                  <div className="w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mb-6">
                    <Package className="w-10 h-10 text-gray-400" />
                  </div>
                  <h3 className="text-xl font-bold text-gray-900 mb-2">Aucune annonce disponible</h3>
                  <p className="text-gray-500 text-center max-w-sm mb-8">
                    Vous n'avez pas encore publié d'annonce. Commencez dès maintenant pour trouver un livreur !
                  </p>
                  <Button
                    className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold h-12 px-8 shadow-lg shadow-orange-500/20"
                    onClick={() => router.push('/expedition')}
                  >
                    <Plus className="w-5 h-5 mr-2" />
                    Créer ma première annonce
                  </Button>
                </div>
              )}

              <Dialog open={detailsOpen} onOpenChange={(o: boolean) => { setDetailsOpen(o); if (!o) { setSelectedAnnouncement(null); setIsEditing(false); } }}>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                  <DialogHeader className="border-b pb-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 bg-orange-100 dark:bg-orange-900/30 rounded-xl flex items-center justify-center">
                          <Package className="w-6 h-6 text-orange-600 dark:text-orange-400" />
                        </div>
                        <div>
                          <DialogTitle className="text-xl">Détails de l'annonce</DialogTitle>
                          <DialogDescription className="font-mono text-xs text-orange-600 break-all">{selectedAnnouncement?.id}</DialogDescription>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          variant={isEditing ? "default" : "outline"}
                          size="sm"
                          onClick={() => {
                            if (isEditing) {
                              const designation = (document.getElementById('edit-designation') as HTMLInputElement)?.value;
                              const description = (document.getElementById('edit-description') as HTMLTextAreaElement)?.value;
                              const amountStr = (document.getElementById('edit-amount') as HTMLInputElement)?.value;
                              const amount = amountStr ? parseFloat(amountStr) : selectedAnnouncement.amount;
                              handleUpdateAnnouncement({
                                amount,
                                packet: {
                                  designation: designation || selectedAnnouncement.packet.designation,
                                  description: description || selectedAnnouncement.packet.description
                                }
                              });
                            } else {
                              setIsEditing(true);
                            }
                          }}
                          className={isEditing ? "bg-green-600 hover:bg-green-700 text-white" : "border-orange-500 text-orange-600 hover:bg-orange-50"}
                        >
                          {isEditing ? "Enregistrer" : "Modifier"}
                        </Button>
                      </div>
                    </div>
                  </DialogHeader>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8 py-6">
                    {/* Colonne Gauche : Infos Trajet & Carte */}
                    <div className="space-y-6">
                      <div className="bg-gray-50 dark:bg-gray-900/50 p-4 rounded-xl space-y-4">
                        <div className="flex items-start gap-3">
                          <div className="w-2 h-2 bg-green-500 rounded-full mt-2" />
                          <div>
                            <p className="text-xs text-gray-400 uppercase font-bold tracking-wider">Point de Retrait (Expéditeur)</p>
                            <p className="font-semibold text-gray-900">
                              {selectedAnnouncement?.shipperFirstName} {selectedAnnouncement?.shipperLastName}
                            </p>
                            <p className="text-sm text-gray-600 font-medium">{selectedAnnouncement?.shipperPhone?.replace(/^\+237/, '') || 'N/A'}</p>
                            <p className="text-sm text-gray-500">
                              {selectedAnnouncement?.pickupAddress?.street || selectedAnnouncement?.pickupAddress?.description || selectedAnnouncement?.pickupAddress?.district}, {selectedAnnouncement?.pickupAddress?.city}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-start gap-3">
                          <div className="w-2 h-2 bg-red-500 rounded-full mt-2" />
                          <div>
                            <p className="text-xs text-gray-400 uppercase font-bold tracking-wider">Point de Livraison (Destinataire)</p>
                            <p className="font-semibold text-gray-900">{selectedAnnouncement?.recipientLastName} {selectedAnnouncement?.recipientFirstName}</p>
                            <p className="text-sm text-gray-600 font-medium">{selectedAnnouncement?.recipientPhone?.replace(/^\+237/, '') || 'N/A'}</p>
                            <p className="text-sm text-gray-500">
                              {selectedAnnouncement?.deliveryAddress?.street || selectedAnnouncement?.deliveryAddress?.description || selectedAnnouncement?.deliveryAddress?.district}, {selectedAnnouncement?.deliveryAddress?.city}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-2xl overflow-hidden border border-gray-200 shadow-sm h-64 relative z-0">
                        {selectedAnnouncement && selectedAnnouncement.pickupAddress?.latitude && selectedAnnouncement.pickupAddress?.longitude && selectedAnnouncement.deliveryAddress?.latitude && selectedAnnouncement.deliveryAddress?.longitude ? (
                          <MapLeaflet
                            center={[
                              (selectedAnnouncement.pickupAddress.latitude + selectedAnnouncement.deliveryAddress.latitude) / 2,
                              (selectedAnnouncement.pickupAddress.longitude + selectedAnnouncement.deliveryAddress.longitude) / 2
                            ]}
                            zoom={10}
                            markers={[
                              { position: [selectedAnnouncement.pickupAddress.latitude, selectedAnnouncement.pickupAddress.longitude], label: "Retrait", color: "#f97316" },
                              { position: [selectedAnnouncement.deliveryAddress.latitude, selectedAnnouncement.deliveryAddress.longitude], label: "Livraison", color: "#10b981" }
                            ]}
                            route={route}
                          />
                        ) : (
                          <div className="w-full h-full bg-gray-50 flex flex-col items-center justify-center text-gray-400 gap-2">
                            <MapIcon className="w-8 h-8 opacity-20" />
                            <p className="text-xs">Carte non disponible</p>
                          </div>
                        )}
                      </div>

                      <div className="flex justify-between items-center p-4 bg-orange-50 dark:bg-orange-900/20 rounded-xl border border-orange-100">
                        <div className="flex items-center gap-2">
                          <MapIcon className="w-5 h-5 text-orange-600" />
                          <span className="font-bold text-gray-900">{selectedAnnouncement?.distance ?? '--'} km</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Clock className="w-5 h-5 text-orange-600" />
                          <span className="font-bold text-gray-900">{selectedAnnouncement?.duration ? Math.round(selectedAnnouncement.duration) : '--'} min</span>
                        </div>
                        {isEditing ? (
                          <div className="flex items-center gap-1">
                            <Input id="edit-amount" type="number" defaultValue={selectedAnnouncement?.amount} className="h-9 w-28 text-sm font-bold text-orange-600 border-orange-200 focus:border-orange-500" />
                            <span className="text-sm font-bold text-orange-600">FCFA</span>
                          </div>
                        ) : (
                          <div className="text-lg font-black text-orange-600">
                            {selectedAnnouncement?.amount?.toLocaleString() || 0} FCFA
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Colonne Droite : Infos Colis & Logistique */}
                    <div className="space-y-6">
                      <div>
                        <h4 className="text-sm font-bold text-gray-900 dark:text-gray-100 uppercase tracking-wider mb-3 border-b pb-1">Détails du Colis</h4>

                        {/* Photo du Colis */}
                        <div className="mb-6">
                          <div className="aspect-video rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50 flex items-center justify-center relative group">
                            {selectedAnnouncement?.packet?.photoPacket ? (
                              <img
                                src={selectedAnnouncement.packet.photoPacket}
                                alt="Colis"
                                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex flex-col items-center gap-2 text-gray-400">
                                <Package className="w-10 h-10 opacity-20" />
                                <p className="text-xs">Aucune photo disponible</p>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-y-4 gap-x-4">
                          <div>
                            <p className="text-xs text-gray-500 mb-1">Désignation</p>
                            {isEditing ? (
                              <Input id="edit-designation" defaultValue={selectedAnnouncement?.packet?.designation} className="h-9 text-sm border-orange-200 focus:border-orange-500" />
                            ) : (
                              <p className="font-semibold text-gray-900">{selectedAnnouncement?.packet?.designation}</p>
                            )}
                          </div>
                          <div>
                            <p className="text-xs text-gray-500 mb-1">Type de colis</p>
                            <p className="font-semibold text-gray-900">{selectedAnnouncement?.packet?.description?.substring(0, 20)}...</p>
                          </div>
                          <div className="col-span-2">
                            <p className="text-xs text-gray-500 mb-1">Description</p>
                            {isEditing ? (
                              <textarea id="edit-description" className="w-full text-sm border border-orange-200 rounded-md p-2 h-24 bg-white focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all outline-none" defaultValue={selectedAnnouncement?.packet?.description} />
                            ) : (
                              <p className="text-sm text-gray-600 leading-relaxed">{selectedAnnouncement?.packet?.description || 'Aucune description fournie'}</p>
                            )}
                          </div>
                          <div>
                            <p className="text-xs text-gray-500 mb-1">Poids approx.</p>
                            <p className="font-semibold text-gray-900">3.5 kg</p>
                          </div>
                          <div>
                            <p className="text-xs text-gray-500 mb-1">Dimensions (Lxlxh)</p>
                            <p className="font-semibold text-gray-900">
                              {selectedAnnouncement?.packet?.length}x{selectedAnnouncement?.packet?.width}x{selectedAnnouncement?.packet?.thickness} cm
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="bg-orange-50 dark:bg-orange-900/20 p-4 rounded-xl space-y-4 border border-orange-100">
                        <p className="text-sm font-bold text-orange-800 dark:text-orange-300 flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4" />
                          Options & Sécurité
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Badge variant="outline" className={selectedAnnouncement?.packet?.fragile ? "border-red-500 text-red-600 bg-red-50 font-semibold" : "opacity-30 border-gray-200 text-gray-400"}>Fragile</Badge>
                          <Badge variant="outline" className={selectedAnnouncement?.packet?.isPerishable ? "border-orange-500 text-orange-600 bg-orange-50 font-semibold" : "opacity-30 border-gray-200 text-gray-400"}>Périssable</Badge>
                          <Badge variant="outline" className={selectedAnnouncement?.isInsured ? "border-green-500 text-green-600 bg-green-50 font-semibold" : "opacity-30 border-gray-200 text-gray-400"}>
                            Assuré ({selectedAnnouncement?.declaredValue || 0} FCFA)
                          </Badge>
                        </div>
                        {/* Transport and urgence sections removed as not relevant */}
                      </div>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>

              <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Êtes-vous absolument sûr ?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Cette action est irréversible. Elle supprimera définitivement votre annonce
                      ainsi que toutes les photos et données associées de nos serveurs.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Annuler</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={executeDelete}
                      className="bg-red-600 hover:bg-red-700 text-white focus:ring-red-600"
                    >
                      Supprimer définitivement
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </section>
        )}

        {/* Réponses Tab */}
        {activeTab === 'reponses' && (
          <section className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold text-gray-900">Réponses aux annonces</h2>
                <p className="text-sm text-gray-500 mt-1">Consultez les livreurs intéressés et assignez une livraison</p>
              </div>
            </div>

            {responsesLoading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
              </div>
            ) : responsesAnnouncements.length === 0 ? (
              <Card className="py-16">
                <CardContent className="flex flex-col items-center justify-center text-center">
                  <MessageSquare className="w-12 h-12 text-gray-300 mb-4" />
                  <h3 className="text-lg font-semibold text-gray-700 mb-2">Aucune annonce</h3>
                  <p className="text-sm text-gray-500">Publiez une annonce pour recevoir des réponses de livreurs</p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4">
                {responsesAnnouncements
                  // Keep pending announcements visible in the Responses tab so the client sees requests on newly created orders.
                  .filter(a => a.status === 'PENDING' || a.status === 'PUBLISHED' || a.status === 'ASSIGNED')
                  .map((announcement) => (
                    <Card key={announcement.id} className="border border-gray-200 shadow-sm hover:shadow-md transition-shadow">
                      <CardContent className="p-4 sm:p-5">
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 mb-2">
                              <h3 className="font-semibold text-gray-900 truncate">{announcement.title}</h3>
                              {announcement.status === 'ASSIGNED' ? (
                                <Badge className="bg-green-100 text-green-700 border-green-200">
                                  <CheckCircle2 className="w-3 h-3 mr-1" />
                                  Assigné
                                </Badge>
                              ) : announcement.status === 'PUBLISHED' ? (
                                <Badge className="bg-blue-100 text-blue-700 border-blue-200">
                                  Publiée
                                </Badge>
                              ) : (
                                <Badge className="bg-yellow-100 text-yellow-700 border-yellow-200">
                                  En attente
                                </Badge>
                              )}
                            </div>
                            {announcement.description && (
                              <p className="text-sm text-gray-500 mb-3 line-clamp-2">{announcement.description}</p>
                            )}
                            <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
                              <div className="flex items-center gap-1">
                                <MapPin className="w-4 h-4 text-orange-500" />
                                <span className="truncate max-w-[180px] sm:max-w-[250px]">
                                  {announcement.pickupAddress?.city || 'N/A'} → {announcement.deliveryAddress?.city || 'N/A'}
                                </span>
                              </div>
                              {announcement.amount && (
                                <div className="flex items-center gap-1">
                                  <DollarSign className="w-4 h-4 text-green-500" />
                                  <span className="font-semibold text-green-600">{announcement.amount.toLocaleString()} FCFA</span>
                                </div>
                              )}
                            </div>

                            {/* Show assigned delivery person details */}
                            {announcement.status === 'ASSIGNED' && announcement.assignedDeliveryPersonFirstName && (
                              <div className="mt-3 p-3 bg-green-50 rounded-lg border border-green-200">
                                <div className="flex items-center gap-2 mb-2">
                                  <div className="w-8 h-8 bg-gradient-to-br from-green-500 to-emerald-500 rounded-full flex items-center justify-center text-white text-xs font-bold">
                                    {announcement.assignedDeliveryPersonFirstName?.charAt(0)}{announcement.assignedDeliveryPersonLastName?.charAt(0)}
                                  </div>
                                  <div>
                                    <p className="text-sm font-semibold text-green-800">
                                      {announcement.assignedDeliveryPersonFirstName} {announcement.assignedDeliveryPersonLastName}
                                    </p>
                                    <p className="text-xs text-green-600">{announcement.assignedDeliveryPersonPhone}</p>
                                  </div>
                                </div>
                                <p className="text-xs text-gray-500">{announcement.assignedDeliveryPersonEmail}</p>
                              </div>
                            )}
                          </div>
                          <div className="flex-shrink-0 self-start">
                            {announcement.status === 'ASSIGNED' ? (
                              <div className="px-3 py-2 bg-green-50 rounded-lg text-sm font-medium text-green-700 whitespace-nowrap">
                                ✓ Livreur assigné
                              </div>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-orange-500 text-orange-600 hover:bg-orange-50 hover:text-orange-700 w-full sm:w-auto"
                                onClick={() => handleViewSubscriptions(announcement)}
                              >
                                <MessageSquare className="w-4 h-4 mr-2" />
                                Voir les réponses
                              </Button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
              </div>
            )}

            {/* Subscriptions Dialog */}
            <Dialog open={subscriptionsDialogOpen} onOpenChange={setSubscriptionsDialogOpen}>
              <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
                <DialogHeader className="border-b pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-orange-100 rounded-xl flex items-center justify-center">
                      <MessageSquare className="w-5 h-5 text-orange-600" />
                    </div>
                    <div>
                      <DialogTitle className="text-lg">Livreurs intéressés</DialogTitle>
                      <DialogDescription className="text-sm text-gray-500">
                        {selectedResponseAnnouncement?.title}
                      </DialogDescription>
                    </div>
                  </div>
                </DialogHeader>

                <div className="py-4 space-y-3">
                  {subscriptionsLoading ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
                    </div>
                  ) : subscriptions.length === 0 ? (
                    <div className="text-center py-12">
                      <User className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                      <p className="text-sm text-gray-500">Aucun livreur n'a encore souscrit à cette annonce</p>
                    </div>
                  ) : (
                    subscriptions.map((sub) => (
                      <div
                        key={sub.subscriptionId}
                        className="p-4 bg-gray-50 rounded-xl border border-gray-100 hover:border-orange-200 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3 flex-1 min-w-0">
                            <div className="w-10 h-10 bg-gradient-to-br from-orange-500 to-amber-500 rounded-full flex items-center justify-center text-white font-bold">
                              {sub.firstName?.charAt(0)}{sub.lastName?.charAt(0)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-gray-900">{sub.lastName} {sub.firstName}</p>
                              <div className="flex items-center gap-3 text-sm text-gray-500 mt-1">
                                <span className="flex items-center gap-1">
                                  <MapPinIcon className="w-3 h-3" />
                                  {sub.phone}
                                </span>
                                {sub.rating && (
                                  <span className="flex items-center gap-1">
                                    <Star className="w-3 h-3 text-yellow-500 fill-current" />
                                    {sub.rating.toFixed(1)}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-gray-400 mt-1">{sub.email}</p>
                            </div>
                          </div>
                          <Button
                            size="sm"
                            disabled={assigningId === sub.deliveryPersonId}
                            className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white shadow-md"
                            onClick={() => handleAssignDeliveryPerson(sub.deliveryPersonId)}
                          >
                            {assigningId === sub.deliveryPersonId ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              'Assigner'
                            )}
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </DialogContent>
            </Dialog>
          </section>
        )}

        {/* Hero and How It Works Section */}
        {activeTab === 'accueil' && (
          <>

            <section className="relative overflow-hidden bg-gradient-to-br from-orange-50 via-white to-amber-50 py-16 sm:py-24 lg:py-32">
              {/* Decorative Elements */}
              <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-bl from-orange-100 to-transparent opacity-50 rounded-full translate-x-1/2 -translate-y-1/2"></div>
              <div className="absolute bottom-0 left-0 w-64 h-64 bg-gradient-to-tr from-amber-100 to-transparent opacity-30 rounded-full -translate-x-1/3 translate-y-1/3"></div>

              <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid lg:grid-cols-2 gap-12 items-center">
                  {/* Left Content */}
                  <div className="text-center lg:text-left">
                    <h2 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-gray-900 leading-tight mb-6">
                      Vous avez un besoin ?
                      <span className="block text-orange-600">Trouvez votre livreur</span>
                    </h2>

                    <p className="text-lg sm:text-xl text-gray-600 mb-8 max-w-2xl">
                      Postez votre annonce et choisissez parmi nos centaines de livreurs disponibles. Repas, courses, documents, colis, pharmacie ou service personnalisé.
                    </p>

                    <div className="flex flex-col sm:flex-row gap-4 justify-center lg:justify-start">
                      <Button
                        size="lg"
                        className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-semibold px-8 shadow-xl shadow-orange-500/20 text-base h-12"
                        onClick={() => {
                          // Pré-remplir le formulaire d'expédition avec quelques infos client basiques
                          try {
                            const expeditionPrefill = {
                              currentStep: 1,
                              senderData: {
                                senderName: `${clientInfo.lastName} ${clientInfo.firstName}`,
                                senderPhone: '',
                                senderEmail: '',
                                senderCountry: 'cameroun',
                                senderRegion: 'centre',
                                senderCity: 'Yaoundé',
                                senderAddress: '',
                                senderLieuDit: ''
                              },
                              recipientData: {
                                recipientName: '', recipientPhone: '', recipientEmail: '', recipientCountry: 'cameroun', recipientRegion: 'centre', recipientCity: 'Yaoundé', recipientAddress: '', recipientLieuDit: ''
                              },
                              packageData: {
                                photo: null, designation: '', description: '', weight: '', length: '', width: '', height: '',
                                isFragile: false, isPerishable: false, isLiquid: false, isInsured: false, declaredValue: '',
                                transportMethod: '', logistics: 'standard', pickup: false, delivery: false
                              },
                              routeData: { departurePointId: null, arrivalPointId: null, departurePointName: '', arrivalPointName: '', distanceKm: 0 },
                              signatureData: { signatureUrl: null },
                              pricing: { basePrice: 0, travelPrice: 0, operatorFee: 0, totalPrice: 0 }
                            };

                            localStorage.setItem('expedition_form_in_progress', JSON.stringify(expeditionPrefill));
                          } catch (e) { console.error('Erreur préfill expedition', e); }

                          router.push('/expedition');
                        }}
                      >
                        <Megaphone className="w-5 h-5 mr-2" />
                        Publier une annonce
                      </Button>
                      <Button
                        size="lg"
                        variant="outline"
                        className="border-2 border-orange-300 text-orange-600 hover:bg-orange-50 font-semibold px-8 h-12 text-base"
                        onClick={() => router.push('/inscription?role=livreur&step=2')}
                      >
                        <Truck className="w-5 h-5 mr-2" />
                        Devenir livreur
                      </Button>
                    </div>

                    {/* Stats */}
                    <div className="flex flex-wrap gap-6 mt-8 justify-center lg:justify-start">
                      <div className="flex items-center gap-2">
                        <Clock className="w-5 h-5 text-blue-500" />
                        <span className="text-sm text-gray-700 font-medium">Suivi en temps réel</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-5 h-5 text-green-500" />
                        <span className="text-sm text-gray-700 font-medium">Paiement sécurisé</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Package className="w-5 h-5 text-red-500" />
                        <span className="text-sm text-gray-700 font-medium">Service client 24/7</span>
                      </div>
                    </div>
                  </div>

                  {/* Right Content - Tracking */}
                  <div className="hidden lg:block">
                    <Card className="shadow-2xl border-2 border-orange-100 bg-white">
                      <CardHeader className="bg-gradient-to-r from-orange-50 to-amber-50 border-b border-orange-100">
                        <CardTitle className="flex items-center gap-2 text-xl">
                          <MapPin className="w-6 h-6 text-orange-600" />
                          Suivre une livraison
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-6">
                        <div className="space-y-4">
                          <div>
                            <Label htmlFor="tracking" className="text-base font-semibold text-gray-800 mb-2">
                              Numéro de suivi
                            </Label>
                            <div className="flex gap-2">
                              <Input
                                id="tracking"
                                placeholder="Entrez votre numéro"
                                value={trackingNumber}
                                onChange={(e) => setTrackingNumber(e.target.value)}
                                className="flex-1 text-base border-gray-300 focus:border-orange-500 focus:ring-orange-500"
                              />
                              <Button size="icon" className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600">
                                <ArrowRight className="w-5 h-5" />
                              </Button>
                            </div>
                          </div>

                          <div className="text-sm text-gray-500">
                            Exemple: TBP-2024-XXXXXXX
                          </div>

                          <div className="flex items-center gap-2 text-sm text-orange-600 bg-orange-50 px-4 py-3 rounded-lg">
                            <Clock className="w-4 h-4" />
                            <span className="font-medium">Dernière livraison il y a 5 minutes</span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                </div>
              </div>
            </section>

            {/* How It Works Section */}
            <section className="py-16 sm:py-24 bg-gradient-to-b from-gray-50 to-white">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="text-center mb-16">
                  <h3 className="text-3xl font-bold text-gray-900 mb-4">
                    Comment ça marche ?
                  </h3>
                  <p className="text-lg text-gray-600 max-w-2xl mx-auto">
                    En seulement 3 étapes simples
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                  {steps.map((step, index) => (
                    <div key={index} className="relative">
                      <div className="text-center">
                        <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-orange-500 to-amber-500 rounded-full text-white text-2xl font-bold shadow-lg mb-6">
                          {step.number}
                        </div>
                        <h4 className="text-xl font-bold text-gray-900 mb-3">
                          {step.title}
                        </h4>
                        <p className="text-gray-600">
                          {step.description}
                        </p>
                      </div>

                      {/* Connector Line */}
                      {index < steps.length - 1 && (
                        <div className="hidden md:block absolute top-8 left-[60%] w-[80%] h-0.5 bg-gradient-to-r from-orange-200 to-transparent"></div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Bottom Navigation */}
      <nav className="sticky bottom-0 bg-white border-t border-gray-200 shadow-lg z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-around py-3">
            <button
              onClick={() => setActiveTab('accueil')}
              className={`flex flex-col items-center gap-1 px-4 py-2 rounded-lg transition-all ${activeTab === 'accueil' ? 'text-orange-600' : 'text-gray-500 hover:text-orange-500'
                }`}
            >
              <Home className="w-6 h-6" />
              <span className="text-xs font-medium">Accueil</span>
            </button>

            <button
              onClick={() => setActiveTab('annonces')}
              className={`flex flex-col items-center gap-1 px-4 py-2 rounded-lg transition-all ${activeTab === 'annonces' ? 'text-orange-600' : 'text-gray-500 hover:text-orange-500'
                }`}
            >
              <Megaphone className="w-6 h-6" />
              <span className="text-xs font-medium">Annonces</span>
            </button>

            <button
              onClick={() => setActiveTab('reponses')}
              className={`flex flex-col items-center gap-1 px-4 py-2 rounded-lg transition-all ${activeTab === 'reponses' ? 'text-orange-600' : 'text-gray-500 hover:text-orange-500'
                }`}
            >
              <MessageSquare className="w-6 h-6" />
              <span className="text-xs font-medium">Réponses</span>
            </button>

            <button
              onClick={() => setActiveTab('livraisons')}
              className={`flex flex-col items-center gap-1 px-4 py-2 rounded-lg transition-all ${activeTab === 'livraisons' ? 'text-orange-600' : 'text-gray-500 hover:text-orange-500'
                }`}
            >
              <Package className="w-6 h-6" />
              <span className="text-xs font-medium">Livraisons</span>
            </button>
          </div>
        </div>
      </nav>
    </div>
  )
}

export default withAuth(ClientLanding, ['CLIENT'])
