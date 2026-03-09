/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, Component } from 'react';
import { 
  Car, 
  Coffee, 
  Wrench, 
  Library, 
  Key, 
  ChevronDown, 
  Globe, 
  Mail, 
  Phone, 
  Send,
  User as UserIcon,
  X,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  ArrowLeft,
  Monitor,
  Zap,
  CupSoda,
  MapPin,
  Hammer,
  Box,
  ShieldCheck,
  GraduationCap,
  Lightbulb,
  BookOpen,
  CreditCard,
  Lock,
  Calendar,
  History,
  Settings,
  LayoutDashboard
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  format, 
  addMonths, 
  subMonths, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  isSameMonth, 
  isSameDay, 
  addDays, 
  eachDayOfInterval,
  isBefore,
  startOfDay
} from 'date-fns';
import { fr } from 'date-fns/locale';
import { 
  auth, 
  googleProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  db, 
  doc, 
  getDoc, 
  setDoc, 
  serverTimestamp,
  onSnapshot,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  updateEmail,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  collection,
  addDoc,
  query,
  where,
  getDocs,
  orderBy,
  updateDoc
} from './firebase';
import type { User } from './firebase';

// --- Types ---

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

const handleFirestoreError = (error: unknown, operationType: OperationType, path: string | null) => {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
};

class ErrorBoundary extends Component<{ children: React.ReactNode }, { hasError: boolean, error: Error | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      let message = "Une erreur inattendue est survenue.";
      try {
        const parsed = JSON.parse(this.state.error?.message || "");
        if (parsed.error && parsed.error.includes("Missing or insufficient permissions")) {
          message = "Vous n'avez pas les permissions nécessaires pour effectuer cette action.";
        }
      } catch (e) {
        // Not a JSON error
      }

      return (
        <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6 text-center">
          <div className="max-w-md">
            <X className="w-16 h-16 text-red-500 mx-auto mb-6" />
            <h2 className="text-2xl font-bold text-white mb-4">Oups !</h2>
            <p className="text-slate-400 mb-8">{message}</p>
            <button 
              onClick={() => window.location.reload()}
              className="bg-blue-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-blue-500 transition-colors"
            >
              Recharger la page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

type Page = 'home' | 'cafe-lounge' | 'garage-associatif' | 'musee' | 'locations' | 'profile';

// --- Components ---

const BookingModal = ({ isOpen, onClose, serviceName, fixedDate }: { isOpen: boolean, onClose: () => void, serviceName: string, fixedDate?: Date }) => {
  const [step, setStep] = useState<'selection' | 'payment' | 'confirmation'>('selection');
  const [selectedDate, setSelectedDate] = useState<Date>(fixedDate || new Date());
  const [currentMonth, setCurrentMonth] = useState<Date>(fixedDate || new Date());
  const [selectedSlots, setSelectedSlots] = useState<string[]>([]);
  const [withProAssistance, setWithProAssistance] = useState(false);
  const [participantCount, setParticipantCount] = useState(1);
  const [tourLanguage, setTourLanguage] = useState<'fr' | 'en'>('fr');
  const [cart, setCart] = useState<{ date: Date, slots: string[], withPro: boolean, participants?: number, language?: string }[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  // Reset state when modal opens or service changes
  useEffect(() => {
    if (isOpen) {
      setStep('selection');
      setSelectedSlots([]);
      setCart([]);
      setWithProAssistance(false);
      setParticipantCount(1);
      setTourLanguage('fr');
      setIsProcessing(false);
      setCardInfo({ number: '', expiry: '', cvc: '', name: '' });
      
      if (fixedDate) {
        setSelectedDate(fixedDate);
        setCurrentMonth(fixedDate);
      } else {
        setSelectedDate(new Date());
        setCurrentMonth(new Date());
      }
    }
  }, [isOpen, serviceName, fixedDate]);

  // Simulated card state
  const [cardInfo, setCardInfo] = useState({ number: '', expiry: '', cvc: '', name: '' });

  const PRICES = {
    garage: 30,
    proAssistance: 25,
    course: 65,
    tour: 35
  };

  const timeSlots = [
    "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"
  ];

  const tourSlots = [
    "09:30 - 11:00", "11:30 - 13:00", "14:00 - 15:30", "16:00 - 17:30"
  ];

  const calendarDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [currentMonth]);

  const addToCart = () => {
    if (selectedSlots.length > 0) {
      setCart([...cart, { 
        date: selectedDate, 
        slots: selectedSlots, 
        withPro: withProAssistance,
        participants: isTour ? participantCount : undefined,
        language: isTour ? tourLanguage : undefined
      }]);
      setSelectedSlots([]);
    }
  };

  const removeFromCart = (index: number) => {
    setCart(cart.filter((_, i) => i !== index));
  };

  const calculateTotal = (): number => {
    const isCourse = serviceName.startsWith('Inscription:');
    const isTour = serviceName === 'Visite Guidée Musée';
    const isRental = serviceName.startsWith('Location:');
    
    if (isCourse) {
      return participantCount * PRICES.course;
    }

    if (isTour) {
      const allTours = cart.length > 0 ? cart : (selectedSlots.length > 0 ? [{ slots: selectedSlots, participants: participantCount }] : []);
      return (allTours as any[]).reduce((acc: number, t: any) => acc + (t.participants || 1) * PRICES.tour, 0);
    }

    if (isRental) {
      const rentalPrices: Record<string, number> = {
        'Location: Cadillac Escalade 6.2L (2016)': 350,
        'Location: Aston Martin V8 Vantage 4.7L (2010)': 650,
        'Location: Lotus 111 S (2003)': 280,
        'Location: Ford Mustang V8 5L Bullitt (2018)': 480
      };
      const price = rentalPrices[serviceName] || 0;
      const days = cart.length > 0 ? cart.length : (selectedSlots.length > 0 ? 1 : 0);
      return days * price;
    }
    
    const allBookings = cart.length > 0 ? cart : (selectedSlots.length > 0 ? [{ slots: selectedSlots, withPro: withProAssistance }] : []);
    return (allBookings as any[]).reduce((acc: number, b: any) => {
      const base = (b.slots?.length || 0) * PRICES.garage;
      const pro = b.withPro ? (b.slots?.length || 0) * PRICES.proAssistance : 0;
      return acc + base + pro;
    }, 0);
  };

  const handlePayment = async () => {
    if (!auth.currentUser) {
      alert("Veuillez vous connecter pour réserver.");
      return;
    }

    setIsProcessing(true);
    
    try {
      const bookingsToSave = cart.length > 0 
        ? cart 
        : [{ 
            date: selectedDate, 
            slots: selectedSlots, 
            withPro: withProAssistance,
            participants: isTour ? participantCount : undefined,
            language: isTour ? tourLanguage : undefined
          }];

      for (const booking of bookingsToSave) {
        const path = 'bookings';
        try {
          await addDoc(collection(db, path), {
            userId: auth.currentUser.uid,
            serviceName,
            date: booking.date.toISOString(),
            slots: booking.slots,
            withPro: booking.withPro || false,
            participants: booking.participants || null,
            language: booking.language || null,
            amount: calculateTotal() / bookingsToSave.length, // Simplified amount per booking
            status: 'confirmed',
            createdAt: serverTimestamp()
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }

      setIsProcessing(false);
      setStep('confirmation');
      setCart([]);
      setSelectedSlots([]);
    } catch (error) {
      console.error("Error saving booking:", error);
      alert("Une erreur est survenue lors de la réservation.");
      setIsProcessing(false);
    }
  };

  const toggleSlot = (slot: string) => {
    if (selectedSlots.includes(slot)) {
      setSelectedSlots(selectedSlots.filter(s => s !== slot));
    } else {
      setSelectedSlots([...selectedSlots, slot].sort());
    }
  };

  if (!isOpen) return null;

  const isCourse = serviceName.startsWith('Inscription:');
  const isTour = serviceName === 'Visite Guidée Musée';
  const isRental = serviceName.startsWith('Location:');
  const totalBookings = cart.length + (selectedSlots.length > 0 ? 1 : 0);
  const totalAmount = calculateTotal();

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        />
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-5xl bg-slate-900 border border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col md:flex-row min-h-[500px]"
        >
          {step === 'confirmation' ? (
            <div className="w-full py-20 flex flex-col items-center justify-center text-center px-6 max-h-[80vh] overflow-y-auto">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                className="w-20 h-20 bg-green-500/20 rounded-full flex items-center justify-center mb-6"
              >
                <CheckCircle2 className="w-10 h-10 text-green-500" />
              </motion.div>
              <h3 className="text-3xl font-bold text-white mb-2">Paiement Réussi !</h3>
              <p className="text-slate-400 mb-8">Votre réservation pour {serviceName} est confirmée.</p>
              <button 
                onClick={onClose}
                className="bg-white text-slate-900 px-8 py-3 rounded-xl font-bold hover:bg-slate-200 transition-colors"
              >
                Fermer
              </button>
            </div>
          ) : step === 'payment' ? (
            <div className="w-full flex flex-col md:flex-row">
              {/* Payment Summary */}
              <div className="flex-1 p-8 border-r border-white/5 bg-slate-800/20">
                <button 
                  onClick={() => setStep('selection')}
                  className="flex items-center gap-2 text-slate-400 hover:text-white mb-8 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Retour à la sélection
                </button>
                <h3 className="text-2xl font-bold text-white mb-6">Récapitulatif</h3>
                <div className="space-y-4 mb-8">
                  <div className="flex justify-between text-slate-400">
                    <span>Service</span>
                    <span className="text-white">{serviceName}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Quantité</span>
                    <span className="text-white">
                      {isCourse || isTour ? `${participantCount} participant(s)` : isRental ? `${totalBookings} jour(s)` : `${totalBookings} session(s)`}
                    </span>
                  </div>
                  <div className="pt-4 border-t border-white/5 flex justify-between items-center">
                    <span className="text-lg font-bold text-white">Total à payer</span>
                    <span className="text-3xl font-bold text-blue-500">{totalAmount}€</span>
                  </div>
                </div>
                <div className="p-4 bg-blue-500/5 rounded-xl border border-blue-500/20 flex gap-3">
                  <Lock className="w-5 h-5 text-blue-500 shrink-0" />
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Vos données de paiement sont cryptées et sécurisées. Nous ne stockons aucune information bancaire sur nos serveurs.
                  </p>
                </div>

                {isRental && (
                  <div className="mt-6 p-4 bg-blue-500/5 rounded-xl border border-blue-500/20">
                    <h4 className="text-sm font-bold text-blue-400 mb-3 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4" />
                      Conditions de location
                    </h4>
                    <ul className="space-y-2">
                      {[
                        'Âge min. 25-30 ans selon modèle',
                        'Permis > 5 ans requis',
                        'Caution par empreinte bancaire',
                        'Assurance tous risques incluse'
                      ].map(cond => (
                        <li key={cond} className="text-[10px] text-slate-400 flex items-center gap-2">
                          <CheckCircle2 className="w-3 h-3 text-blue-500" />
                          {cond}
                        </li>
                      ))}
                    </ul>
                    <p className="text-[9px] text-slate-500 mt-3 italic">
                      En procédant au paiement, vous acceptez les conditions générales de location.
                    </p>
                  </div>
                )}
              </div>

              {/* Card Form */}
              <div className="w-full md:w-96 p-8 flex flex-col">
                <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-blue-500" />
                  Paiement par carte
                </h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Nom sur la carte</label>
                    <input 
                      type="text" 
                      placeholder="M. Jean Dupont"
                      className="w-full bg-slate-950 border border-white/10 rounded-lg px-4 py-3 text-white focus:border-blue-500 outline-none transition-colors"
                      value={cardInfo.name}
                      onChange={e => setCardInfo({...cardInfo, name: e.target.value})}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Numéro de carte</label>
                    <input 
                      type="text" 
                      placeholder="0000 0000 0000 0000"
                      className="w-full bg-slate-950 border border-white/10 rounded-lg px-4 py-3 text-white focus:border-blue-500 outline-none transition-colors"
                      value={cardInfo.number}
                      onChange={e => setCardInfo({...cardInfo, number: e.target.value})}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Expiration</label>
                      <input 
                        type="text" 
                        placeholder="MM/YY"
                        className="w-full bg-slate-950 border border-white/10 rounded-lg px-4 py-3 text-white focus:border-blue-500 outline-none transition-colors"
                        value={cardInfo.expiry}
                        onChange={e => setCardInfo({...cardInfo, expiry: e.target.value})}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">CVC</label>
                      <input 
                        type="text" 
                        placeholder="123"
                        className="w-full bg-slate-950 border border-white/10 rounded-lg px-4 py-3 text-white focus:border-blue-500 outline-none transition-colors"
                        value={cardInfo.cvc}
                        onChange={e => setCardInfo({...cardInfo, cvc: e.target.value})}
                      />
                    </div>
                  </div>
                </div>
                <button 
                  disabled={isProcessing || !cardInfo.number || !cardInfo.name}
                  onClick={handlePayment}
                  className="w-full mt-8 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white py-4 rounded-xl font-bold transition-all shadow-xl shadow-blue-600/20 flex items-center justify-center gap-3"
                >
                  {isProcessing ? (
                    <>
                      <div className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                      Traitement...
                    </>
                  ) : (
                    `Payer ${totalAmount}€`
                  )}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Left Side: Calendar & Selection */}
              <div className="flex-1 p-6 border-r border-white/5 flex flex-col">
                {!isCourse ? (
                  <>
                    <div className="flex items-center justify-between mb-6">
                      <h3 className="text-xl font-bold text-white">Choisir une date</h3>
                      <div className="flex gap-2">
                        <button onClick={() => setCurrentMonth(subMonths(currentMonth, 1))} className="p-2 hover:bg-white/5 rounded-lg transition-colors">
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} className="p-2 hover:bg-white/5 rounded-lg transition-colors">
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                    
                    <div className="text-center mb-4 font-medium text-blue-400 capitalize">
                      {format(currentMonth, 'MMMM yyyy', { locale: fr })}
                    </div>

                    <div className="grid grid-cols-7 gap-1 mb-2">
                      {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(d => (
                        <div key={d} className="text-[10px] uppercase tracking-widest text-slate-500 font-bold py-2">
                          {d}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-1 mb-6">
                      {calendarDays.map((day, i) => {
                        const isSelected = isSameDay(day, selectedDate);
                        const isCurrentMonth = isSameMonth(day, currentMonth);
                        const isPast = isBefore(day, startOfDay(new Date()));
                        const inCart = cart.some(b => isSameDay(b.date, day));
                        
                        return (
                          <button
                            key={i}
                            disabled={isPast}
                            onClick={() => setSelectedDate(day)}
                            className={`
                              aspect-square flex flex-col items-center justify-center rounded-lg text-sm transition-all relative
                              ${!isCurrentMonth ? 'text-slate-700' : 'text-slate-300'}
                              ${isSelected ? 'bg-blue-600 text-white font-bold shadow-lg shadow-blue-600/20' : 'hover:bg-white/5'}
                              ${isPast ? 'opacity-20 cursor-not-allowed' : 'cursor-pointer'}
                            `}
                          >
                            {format(day, 'd')}
                            {inCart && !isSelected && (
                              <div className="absolute bottom-1 w-1 h-1 bg-blue-500 rounded-full" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Cart Summary (Desktop) */}
                    {cart.length > 0 && (
                      <div className="mt-auto pt-6 border-t border-white/5 hidden md:block">
                        <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-4">Votre sélection ({cart.length})</h4>
                        <div className="space-y-2 max-h-[120px] overflow-y-auto pr-2 custom-scrollbar">
                          {cart.map((item, idx) => (
                            <div key={idx} className="flex items-center justify-between bg-white/5 p-2 rounded-lg border border-white/5">
                              <div className="text-xs">
                                <span className="text-blue-400 font-bold">{format(item.date, 'd MMM', { locale: fr })}</span>
                                <span className="text-slate-500 ml-2">{item.slots.length}h</span>
                              </div>
                              <button onClick={() => removeFromCart(idx)} className="text-slate-500 hover:text-red-400">
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex-1 p-12 flex flex-col items-center justify-center text-center bg-slate-800/20">
                    <div className="w-16 h-16 bg-blue-500/10 rounded-full flex items-center justify-center mb-6">
                      <Clock className="w-8 h-8 text-blue-500" />
                    </div>
                    <h3 className="text-2xl font-bold text-white mb-4">Date Fixée</h3>
                    <p className="text-slate-400 mb-6 max-w-sm">
                      Ce cours a lieu à une date précise. Veuillez confirmer votre présence pour le :
                    </p>
                    <div className="bg-blue-600/20 border border-blue-500/30 px-6 py-3 rounded-xl text-blue-400 font-bold text-lg">
                      {format(selectedDate, 'EEEE d MMMM yyyy', { locale: fr })}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Side: Slots & Cart Actions */}
              <div className="w-full md:w-96 p-6 bg-slate-800/50 flex flex-col">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-xl font-bold text-white">{isCourse ? 'Détails' : 'Horaires'}</h3>
                  <button onClick={onClose} className="p-2 hover:bg-white/5 rounded-lg transition-colors md:hidden">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {!isCourse ? (
                  <>
                    <div className="flex items-center gap-2 text-slate-400 text-sm mb-6">
                      <Clock className="w-4 h-4" />
                      <span>{format(selectedDate, 'EEEE d MMMM', { locale: fr })}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 mb-6 max-h-[250px] overflow-y-auto pr-2 custom-scrollbar">
                      {(isTour ? tourSlots : isRental ? ['Journée Entière (09:00 - 18:00)'] : timeSlots).map(slot => (
                        <button
                          key={slot}
                          onClick={() => {
                            if (isTour || isRental) {
                              setSelectedSlots([slot]); // Only one slot for tour or rental
                            } else {
                              toggleSlot(slot);
                            }
                          }}
                          className={`
                            py-3 rounded-lg text-sm font-medium transition-all border
                            ${selectedSlots.includes(slot)
                              ? 'bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-600/20' 
                              : 'bg-slate-900 border-white/5 text-slate-400 hover:border-white/20 hover:text-white'}
                            ${isRental ? 'col-span-2' : ''}
                          `}
                        >
                          {slot}
                        </button>
                      ))}
                    </div>

                    {isRental && (
                      <div className="mb-6 p-4 bg-blue-500/5 rounded-xl border border-blue-500/20">
                        <div className="flex items-center gap-2 text-blue-400 text-xs font-bold uppercase tracking-widest mb-2">
                          <ShieldCheck className="w-4 h-4" />
                          Assurance Incluse
                        </div>
                        <p className="text-[10px] text-slate-400 leading-relaxed">
                          Toutes nos locations incluent une assurance tous risques. Une caution sera demandée lors de la prise en charge du véhicule.
                        </p>
                      </div>
                    )}

                    {isTour && (
                      <div className="space-y-6 mb-6">
                        <div className="p-4 bg-slate-900 rounded-xl border border-white/5">
                          <span className="text-xs text-slate-500 uppercase font-bold tracking-widest block mb-3">Langue de la visite</span>
                          <div className="flex gap-2">
                            <button 
                              onClick={() => setTourLanguage('fr')}
                              className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all border ${tourLanguage === 'fr' ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-white/5 text-slate-400'}`}
                            >
                              Français
                            </button>
                            <button 
                              onClick={() => setTourLanguage('en')}
                              className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all border ${tourLanguage === 'en' ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-white/5 text-slate-400'}`}
                            >
                              English
                            </button>
                          </div>
                        </div>
                        <div className="p-4 bg-slate-900 rounded-xl border border-white/5">
                          <span className="text-xs text-slate-500 uppercase font-bold tracking-widest block mb-3">Nombre de participants</span>
                          <div className="flex items-center gap-4">
                            <button 
                              onClick={() => setParticipantCount(Math.max(1, participantCount - 1))}
                              className="w-10 h-10 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center hover:bg-white/10 transition-colors"
                            >
                              -
                            </button>
                            <span className="text-xl font-bold text-white w-8 text-center">{participantCount}</span>
                            <button 
                              onClick={() => setParticipantCount(Math.min(6, participantCount + 1))}
                              className="w-10 h-10 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center hover:bg-white/10 transition-colors"
                            >
                              +
                            </button>
                          </div>
                          <p className="text-[10px] text-slate-500 mt-2 uppercase tracking-wider">Max 6 personnes par groupe</p>
                        </div>
                      </div>
                    )}

                    {serviceName === 'Utilisation du Garage' && (
                      <div className="mb-6 flex items-center gap-3 p-3 bg-blue-500/5 rounded-lg border border-blue-500/20">
                        <input 
                          type="checkbox" 
                          id="pro-assist"
                          checked={withProAssistance}
                          onChange={(e) => setWithProAssistance(e.target.checked)}
                          className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-blue-500"
                        />
                        <label htmlFor="pro-assist" className="text-sm text-slate-300 cursor-pointer select-none">
                          Assistance pro (+25€/h)
                        </label>
                      </div>
                    )}

                    <button 
                      disabled={selectedSlots.length === 0}
                      onClick={addToCart}
                      className="w-full py-3 bg-white/5 hover:bg-white/10 text-white rounded-xl font-bold border border-white/10 transition-all mb-8 flex items-center justify-center gap-2 disabled:opacity-30"
                    >
                      Ajouter une autre date
                    </button>
                  </>
                ) : (
                  <div className="space-y-6 mb-8">
                    <div className="p-4 bg-slate-900 rounded-xl border border-white/5">
                      <span className="text-xs text-slate-500 uppercase font-bold tracking-widest block mb-3">Nombre de participants</span>
                      <div className="flex items-center gap-4">
                        <button 
                          onClick={() => setParticipantCount(Math.max(1, participantCount - 1))}
                          className="w-10 h-10 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center hover:bg-white/10 transition-colors"
                        >
                          -
                        </button>
                        <span className="text-xl font-bold text-white w-8 text-center">{participantCount}</span>
                        <button 
                          onClick={() => setParticipantCount(Math.min(10, participantCount + 1))}
                          className="w-10 h-10 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center hover:bg-white/10 transition-colors"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="p-4 bg-slate-900 rounded-xl border border-white/5">
                      <span className="text-xs text-slate-500 uppercase font-bold tracking-widest block mb-1">Durée</span>
                      <span className="text-white font-medium">3 Heures</span>
                    </div>
                    <div className="p-4 bg-slate-900 rounded-xl border border-white/5">
                      <span className="text-xs text-slate-500 uppercase font-bold tracking-widest block mb-1">Lieu</span>
                      <span className="text-white font-medium">Atelier Principal</span>
                    </div>
                  </div>
                )}

                <div className="mt-auto pt-6 border-t border-white/5">
                  <div className="mb-4">
                    <span className="text-xs text-slate-500 uppercase font-bold tracking-widest block mb-1">Service</span>
                    <span className="text-white font-medium">{serviceName}</span>
                  </div>
                  <button 
                    disabled={!isCourse && selectedSlots.length === 0 && cart.length === 0}
                    onClick={() => setStep('payment')}
                    className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white py-4 rounded-xl font-bold transition-all shadow-xl shadow-blue-600/20 flex items-center justify-center gap-2"
                  >
                    Passer au paiement ({totalAmount}€)
                  </button>
                </div>
              </div>
              
              <button onClick={onClose} className="absolute top-4 right-4 p-2 hover:bg-white/5 rounded-lg transition-colors hidden md:block">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

const Header = ({ onNavigate, currentPage, user, onOpenAuth, onLogout }: { 
  onNavigate: (page: Page) => void, 
  currentPage: Page,
  user: User | null,
  onOpenAuth: (mode: 'login' | 'register') => void,
  onLogout: () => void
}) => (
  <header className="sticky top-0 z-50 w-full border-b border-white/5 bg-[#0f172a]/90 backdrop-blur-md">
    <div className="container mx-auto px-4 md:px-10 py-4 flex items-center justify-between">
      <div 
        className="flex items-center gap-3 text-slate-200 cursor-pointer group"
        onClick={() => onNavigate('home')}
      >
        <Car className="w-8 h-8 group-hover:text-blue-500 transition-colors" />
        <h1 className="text-xl font-bold tracking-tight uppercase">Auto Hub</h1>
      </div>
      <nav className="hidden lg:flex items-center gap-8">
        <button 
          onClick={() => onNavigate('cafe-lounge')}
          className={`text-sm font-medium transition-colors ${currentPage === 'cafe-lounge' ? 'text-blue-500' : 'text-slate-300 hover:text-white'}`}
        >
          Café Lounge
        </button>
        <button 
          onClick={() => onNavigate('garage-associatif')}
          className={`text-sm font-medium transition-colors ${currentPage === 'garage-associatif' ? 'text-blue-500' : 'text-slate-300 hover:text-white'}`}
        >
          Garage Associatif
        </button>
        <button 
          onClick={() => onNavigate('musee')}
          className={`text-sm font-medium transition-colors ${currentPage === 'musee' ? 'text-blue-500' : 'text-slate-300 hover:text-white'}`}
        >
          Musée
        </button>
        <button 
          onClick={() => onNavigate('locations')}
          className={`text-sm font-medium transition-colors ${currentPage === 'locations' ? 'text-blue-500' : 'text-slate-300 hover:text-white'}`}
        >
          Locations
        </button>
        <a href="#" className="text-sm font-medium text-slate-300 hover:text-white transition-colors">
          À Propos
        </a>
      </nav>
      <div className="flex items-center gap-4">
        {user ? (
          <div className="flex items-center gap-4">
            <button 
              onClick={() => onNavigate('profile')}
              className={`hidden sm:flex items-center gap-3 group ${currentPage === 'profile' ? 'text-blue-500' : 'text-slate-300 hover:text-white'}`}
            >
              {user.photoURL ? (
                <img src={user.photoURL} alt={user.displayName || ''} className="w-8 h-8 rounded-full border border-white/10 group-hover:border-blue-500 transition-colors" referrerPolicy="no-referrer" />
              ) : (
                <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center border border-white/10 group-hover:border-blue-500 transition-colors">
                  <UserIcon className="w-4 h-4" />
                </div>
              )}
              <span className="text-sm font-medium transition-colors">{user.displayName || user.email}</span>
            </button>
            <button 
              onClick={onLogout}
              className="text-sm font-medium text-slate-400 hover:text-white transition-colors"
            >
              Déconnexion
            </button>
          </div>
        ) : (
          <button 
            onClick={() => onOpenAuth('login')}
            className="hidden sm:flex items-center gap-2 text-sm font-medium px-4 py-2 text-slate-300 hover:text-white transition-colors"
          >
            <UserIcon className="w-4 h-4" />
            Connexion
          </button>
        )}
        {!user && (
          <button 
            onClick={() => onOpenAuth('register')}
            className="bg-slate-200 hover:bg-white text-slate-900 px-6 py-2 rounded-lg text-sm font-bold transition-all shadow-sm"
          >
            Rejoindre le Club
          </button>
        )}
      </div>
    </div>
  </header>
);

const Hero = ({ onBook }: { onBook: (service: string) => void }) => (
  <section className="relative h-[85vh] flex items-center justify-center overflow-hidden">
    <div className="absolute inset-0 z-0">
      <div className="absolute inset-0 hero-gradient z-10"></div>
      <img 
        src="https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&q=80&w=1920" 
        alt="Hero Background" 
        className="w-full h-full object-cover"
        referrerPolicy="no-referrer"
      />
    </div>
    <div className="container mx-auto px-4 relative z-20 text-center flex flex-col items-center">
      <motion.span 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="inline-block py-1 px-3 rounded-full bg-blue-500/20 text-blue-400 text-xs font-bold tracking-widest uppercase mb-6 border border-blue-500/30"
      >
        La Destination Automobile Ultime
      </motion.span>
      <motion.h2 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="text-5xl md:text-7xl font-bold text-white mb-6 max-w-4xl leading-tight"
      >
        Votre <span className="text-blue-500">Style de Vie</span> Automobile, Tout au Même Endroit
      </motion.h2>
      <motion.p 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="text-slate-300 text-lg md:text-xl max-w-2xl mb-10 font-light"
      >
        Découvrez un centre de classe mondiale pour les passionnés d'automobile, des simulateurs de course professionnels à un musée de chefs-d'œuvre emblématiques.
      </motion.p>
      <motion.div 
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.3 }}
        className="flex flex-col sm:flex-row gap-4"
      >
        <button 
          onClick={() => document.getElementById('services')?.scrollIntoView({ behavior: 'smooth' })}
          className="bg-slate-100 text-[#0f172a] px-10 py-4 rounded-lg font-bold text-lg hover:bg-white transition-all shadow-xl"
        >
          Explorer nos services
        </button>
        <button 
          onClick={() => onBook('Visite du centre')}
          className="bg-transparent text-white border border-white/30 px-10 py-4 rounded-lg font-bold text-lg hover:bg-white/10 transition-all backdrop-blur-sm"
        >
          Réserver une visite
        </button>
      </motion.div>
    </div>
    <div className="absolute bottom-10 left-1/2 -translate-x-1/2 animate-bounce">
      <ChevronDown className="text-white/50 w-8 h-8" />
    </div>
  </section>
);

const ServiceCard = ({ 
  icon: Icon, 
  title, 
  description, 
  image, 
  onClick 
}: { 
  icon: any, 
  title: string, 
  description: string, 
  image: string, 
  onClick: () => void 
}) => (
  <motion.div 
    whileHover={{ y: -8 }}
    className="group relative overflow-hidden rounded-xl bg-slate-900 border border-slate-800 transition-all cursor-pointer"
    onClick={onClick}
  >
    <div className="aspect-[4/5] relative overflow-hidden">
      <img 
        src={image} 
        alt={title} 
        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
        referrerPolicy="no-referrer"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0f172a] via-transparent to-transparent"></div>
      <div className="absolute bottom-6 left-6 right-6">
        <Icon className="w-6 h-6 mb-3 text-blue-400" />
        <h4 className="text-2xl font-bold text-white mb-2">{title}</h4>
        <p className="text-slate-300 text-sm opacity-0 group-hover:opacity-100 transition-opacity duration-300">
          {description}
        </p>
        <div className="mt-4 flex items-center gap-2 text-blue-400 text-xs font-bold uppercase tracking-widest opacity-0 group-hover:opacity-100 transition-opacity duration-300">
          <span>En savoir plus</span>
          <ChevronRight className="w-3 h-3" />
        </div>
      </div>
    </div>
  </motion.div>
);

const Services = ({ onNavigate, onBook }: { onNavigate: (page: Page) => void, onBook: (service: string) => void }) => (
  <section id="services" className="py-24 bg-[#0f172a]">
    <div className="container mx-auto px-4">
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-16 gap-6">
        <div className="max-w-2xl">
          <h3 className="font-bold tracking-widest uppercase text-sm text-blue-500 mb-4">Nos Services</h3>
          <h2 className="text-4xl md:text-5xl font-bold text-white">Conçu pour l'<span className="text-blue-500">excellence</span></h2>
        </div>
        <p className="text-slate-400 max-w-md">
          Découvrez une suite de services haut de gamme adaptés au conducteur averti et au collectionneur passionné.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <ServiceCard 
          icon={Coffee}
          title="Café Lounge"
          description="Un espace détente exclusif avec des simulateurs de course de pointe et des boissons artisanales."
          image="https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&q=80&w=800"
          onClick={() => onNavigate('cafe-lounge')}
        />
        <ServiceCard 
          icon={Wrench}
          title="Garage Associatif"
          description="Des installations professionnelles pour l'entretien et la restauration de vos véhicules d'exception."
          image="https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&q=80&w=800"
          onClick={() => onNavigate('garage-associatif')}
        />
        <ServiceCard 
          icon={Library}
          title="Musée Auto"
          description="Une collection organisée de l'histoire de l'automobile, comprenant des chefs-d'œuvre rares."
          image="https://images.unsplash.com/photo-1566933293069-b55c7f326dd4?auto=format&fit=crop&q=80&w=800"
          onClick={() => onNavigate('musee')}
        />
        <ServiceCard 
          icon={Key}
          title="Agence de Location"
          description="Découvrez le frisson de conduire des voitures emblématiques de notre collection."
          image="https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&q=80&w=800"
          onClick={() => onNavigate('locations')}
        />
      </div>
    </div>
  </section>
);

const MapSection = () => (
  <section className="py-24 bg-[#0f172a]">
    <div className="container mx-auto px-4">
      <div className="text-center mb-12">
        <div className="inline-flex p-3 bg-blue-500/10 rounded-xl mb-4">
          <MapPin className="w-8 h-8 text-blue-500" />
        </div>
        <h2 className="text-4xl font-bold text-white mb-4">Où nous trouver</h2>
        <p className="text-slate-400 max-w-2xl mx-auto">
          Situé au cœur du pôle automobile, notre centre est facilement accessible. Venez nous rendre visite !
        </p>
      </div>
      <div className="h-[450px] rounded-2xl overflow-hidden border border-white/10 shadow-2xl relative">
        <iframe 
          src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2761.470502773446!2d6.12536631558231!3d46.20439067911648!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x478c64d246693315%3A0x5033767803537e66!2sGen%C3%A8ve!5e0!3m2!1sfr!2sch!4v1646735150000!5m2!1sfr!2sch" 
          width="100%" 
          height="100%" 
          style={{ border: 0 }} 
          allowFullScreen={true} 
          loading="lazy" 
          referrerPolicy="no-referrer-when-downgrade"
          className="grayscale invert contrast-125 opacity-80"
        ></iframe>
        <div className="absolute bottom-8 left-8 bg-slate-900/90 backdrop-blur-md p-6 rounded-xl border border-white/10 max-w-xs">
          <h4 className="text-white font-bold mb-2">Auto Hub</h4>
          <p className="text-slate-400 text-sm mb-4">123 Avenue du Circuit, 1200 Genève, Suisse</p>
          <div className="flex items-center gap-2 text-blue-400 text-sm font-semibold">
            <Phone className="w-4 h-4" />
            +41 22 123 45 67
          </div>
        </div>
      </div>
    </div>
  </section>
);

const CafeLoungePage = ({ onBook }: { onBook: (service: string) => void }) => (
  <motion.div 
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    className="bg-[#0f172a]"
  >
    {/* Hero Section */}
    <section className="relative h-[60vh] flex items-center overflow-hidden">
      <div className="absolute inset-0">
        <div className="absolute inset-0 bg-gradient-to-r from-[#0f172a] via-[#0f172a]/80 to-transparent z-10"></div>
        <img 
          src="https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&q=80&w=1920" 
          alt="Café Lounge" 
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
      </div>
      <div className="container mx-auto px-4 relative z-20">
        <motion.div 
          initial={{ x: -50, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          className="max-w-2xl"
        >
          <span className="text-blue-500 font-bold tracking-widest uppercase text-sm mb-4 block">Expérience Sensorielle</span>
          <h1 className="text-5xl md:text-6xl font-bold text-white mb-6">Le Café Lounge</h1>
          <p className="text-slate-300 text-lg mb-8 leading-relaxed">
            Plus qu'un simple café, c'est le point de ralliement des passionnés. Un lieu où l'arôme du café fraîchement torréfié rencontre l'adrénaline de la piste virtuelle.
          </p>
          <button 
            onClick={() => onBook('Session Simulateur')}
            className="bg-blue-600 hover:bg-blue-500 text-white px-8 py-4 rounded-lg font-bold transition-all shadow-lg shadow-blue-600/20 flex items-center gap-2"
          >
            Réserver un simulateur
            <ChevronRight className="w-5 h-5" />
          </button>
        </motion.div>
      </div>
    </section>

    {/* Content Sections */}
    <section className="py-24">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-20 items-center mb-32">
          <div className="space-y-8">
            <div className="inline-flex p-3 bg-blue-500/10 rounded-xl">
              <CupSoda className="w-8 h-8 text-blue-500" />
            </div>
            <h2 className="text-4xl font-bold text-white">L'Art du Café & Détente</h2>
            <p className="text-slate-400 text-lg leading-relaxed">
              Nous collaborons avec les meilleurs torréfacteurs locaux pour vous offrir une expérience caféinée d'exception. Que vous soyez ici pour travailler dans notre espace lounge calme ou pour discuter mécanique entre amis, notre sélection de boissons et pâtisseries artisanales saura vous ravir.
            </p>
            <ul className="space-y-4">
              {['Mélanges exclusifs "Auto Hub"', 'Espace Wi-Fi haut débit', 'Ambiance sonore immersive', 'Terrasse panoramique'].map(item => (
                <li key={item} className="flex items-center gap-3 text-slate-300">
                  <CheckCircle2 className="w-5 h-5 text-blue-500" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative">
            <div className="absolute -inset-4 bg-blue-500/20 blur-3xl rounded-full"></div>
            <img 
              src="https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&q=80&w=1000" 
              alt="Coffee Art" 
              className="relative rounded-2xl shadow-2xl border border-white/5"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-20 items-center">
          <div className="order-2 lg:order-1 relative">
            <div className="absolute -inset-4 bg-blue-500/20 blur-3xl rounded-full"></div>
            <img 
              src="https://images.unsplash.com/photo-1547394765-185e1e68f34e?auto=format&fit=crop&q=80&w=1000" 
              alt="Racing Simulators" 
              className="relative rounded-2xl shadow-2xl border border-white/5"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="order-1 lg:order-2 space-y-8">
            <div className="inline-flex p-3 bg-blue-500/10 rounded-xl">
              <Monitor className="w-8 h-8 text-blue-500" />
            </div>
            <h2 className="text-4xl font-bold text-white">Simulateurs de Course Pro</h2>
            <p className="text-slate-400 text-lg leading-relaxed">
              Prenez le volant sur les circuits les plus célèbres du monde. Nos simulateurs haut de gamme utilisent la technologie Direct Drive et des châssis dynamiques pour une immersion totale.
            </p>
            <div className="grid grid-cols-2 gap-6">
              <div className="p-6 bg-slate-900 rounded-xl border border-white/5">
                <Zap className="w-6 h-6 text-blue-500 mb-3" />
                <h4 className="text-white font-bold mb-2">Direct Drive</h4>
                <p className="text-slate-500 text-sm">Retour de force ultra-précis pour ressentir chaque vibreur.</p>
              </div>
              <div className="p-6 bg-slate-900 rounded-xl border border-white/5">
                <Monitor className="w-6 h-6 text-blue-500 mb-3" />
                <h4 className="text-white font-bold mb-2">Triple Screen</h4>
                <p className="text-slate-500 text-sm">Vision périphérique complète pour une immersion maximale.</p>
              </div>
            </div>
            <button 
              onClick={() => onBook('Session Simulateur')}
              className="w-full py-4 bg-white/5 hover:bg-white/10 text-white rounded-xl font-bold border border-white/10 transition-all"
            >
              Voir les créneaux disponibles
            </button>
          </div>
        </div>

        {/* Menu Section */}
        <div className="mt-32">
          <div className="text-center mb-16">
            <div className="inline-flex p-3 bg-blue-500/10 rounded-xl mb-4">
              <CupSoda className="w-8 h-8 text-blue-500" />
            </div>
            <h2 className="text-4xl font-bold text-white mb-4">La Carte du Lounge</h2>
            <p className="text-slate-400 max-w-2xl mx-auto">
              Une sélection raffinée pour accompagner vos moments de détente ou vos sessions de pilotage.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 max-w-5xl mx-auto">
            {/* Boissons Chaudes */}
            <div className="space-y-8">
              <h3 className="text-2xl font-bold text-white border-b border-white/10 pb-4">Caféterie & Thés</h3>
              <div className="space-y-6">
                {[
                  { name: 'Espresso Signature', price: '4.50', desc: 'Mélange exclusif Auto Hub' },
                  { name: 'Cappuccino Velouté', price: '5.50', desc: 'Mousse de lait onctueuse' },
                  { name: 'Latte Macchiato', price: '6.00', desc: 'Trois couches de gourmandise' },
                  { name: 'Thé Grand Cru', price: '5.00', desc: 'Sélection de thés bio' },
                ].map((item) => (
                  <div key={item.name} className="flex justify-between items-start group">
                    <div>
                      <h4 className="text-white font-semibold group-hover:text-blue-400 transition-colors">{item.name}</h4>
                      <p className="text-slate-500 text-sm">{item.desc}</p>
                    </div>
                    <span className="text-blue-500 font-mono">{item.price} CHF</span>
                  </div>
                ))}
              </div>
            </div>

            {/* En-cas & Rafraîchissements */}
            <div className="space-y-8">
              <h3 className="text-2xl font-bold text-white border-b border-white/10 pb-4">Snacks & Fraîcheur</h3>
              <div className="space-y-6">
                {[
                  { name: 'Cookie Artisanal', price: '4.00', desc: 'Pépites de chocolat noir & fleur de sel' },
                  { name: 'Muffin du Jour', price: '5.00', desc: 'Recette maison changeante' },
                  { name: 'Smoothie Énergie', price: '7.50', desc: 'Fruits frais pressés' },
                  { name: 'Limonade Maison', price: '6.50', desc: 'Citron bio & menthe fraîche' },
                ].map((item) => (
                  <div key={item.name} className="flex justify-between items-start group">
                    <div>
                      <h4 className="text-white font-semibold group-hover:text-blue-400 transition-colors">{item.name}</h4>
                      <p className="text-slate-500 text-sm">{item.desc}</p>
                    </div>
                    <span className="text-blue-500 font-mono">{item.price} CHF</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  </motion.div>
);

const MuseePage = ({ onNavigate, onBook }: { onNavigate: (page: Page) => void, onBook: (service: string) => void }) => (
  <motion.div 
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    className="bg-[#0f172a]"
  >
    {/* Hero Section */}
    <section className="relative h-[60vh] flex items-center overflow-hidden">
      <div className="absolute inset-0">
        <div className="absolute inset-0 bg-gradient-to-r from-[#0f172a] via-[#0f172a]/80 to-transparent z-10"></div>
        <img 
          src="https://images.unsplash.com/photo-1566933293069-b55c7f326dd4?auto=format&fit=crop&q=80&w=1920" 
          alt="Musée Auto" 
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
      </div>
      <div className="container mx-auto px-4 relative z-20">
        <motion.div 
          initial={{ x: -50, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          className="max-w-2xl"
        >
          <span className="text-blue-500 font-bold tracking-widest uppercase text-sm mb-4 block">Patrimoine & Passion</span>
          <h1 className="text-5xl md:text-6xl font-bold text-white mb-6">Le Musée Auto</h1>
          <p className="text-slate-300 text-lg mb-8 leading-relaxed">
            Une immersion au cœur de l'histoire automobile. Notre collection privée rassemble des pièces rares, des icônes du design et des monstres de puissance.
          </p>
          <div className="flex flex-wrap gap-4">
            <button 
              onClick={() => onNavigate('locations')}
              className="bg-blue-600 hover:bg-blue-500 text-white px-8 py-4 rounded-lg font-bold transition-all shadow-lg shadow-blue-600/20 flex items-center gap-2"
            >
              Découvrir les véhicules louables
              <ChevronRight className="w-5 h-5" />
            </button>
            <button 
              onClick={() => onBook('Visite Guidée Musée')}
              className="bg-white/10 hover:bg-white/20 text-white border border-white/20 px-8 py-4 rounded-lg font-bold transition-all backdrop-blur-sm flex items-center gap-2"
            >
              Réserver une visite guidée
              <Library className="w-5 h-5" />
            </button>
          </div>
        </motion.div>
      </div>
    </section>

    {/* Concept Section */}
    <section className="py-24">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-20 items-center mb-32">
          <div className="space-y-8">
            <div className="inline-flex p-3 bg-blue-500/10 rounded-xl">
              <Library className="w-8 h-8 text-blue-500" />
            </div>
            <h2 className="text-4xl font-bold text-white">Un Concept Unique</h2>
            <p className="text-slate-400 text-lg leading-relaxed">
              Le Musée Auto Hub n'est pas un musée comme les autres. C'est un espace vivant où chaque véhicule exposé est maintenu en parfait état de marche. 
            </p>
            <div className="space-y-4">
              <div className="flex gap-4 p-4 bg-slate-900 rounded-xl border border-white/5">
                <Zap className="w-6 h-6 text-blue-500 shrink-0" />
                <div>
                  <h4 className="text-white font-bold mb-1">Exposition Dynamique</h4>
                  <p className="text-slate-400 text-sm">Notre collection tourne régulièrement pour offrir de nouvelles découvertes à chaque visite.</p>
                </div>
              </div>
              <div className="flex gap-4 p-4 bg-slate-900 rounded-xl border border-white/5">
                <Key className="w-6 h-6 text-blue-500 shrink-0" />
                <div>
                  <h4 className="text-white font-bold mb-1">Du Musée à la Route</h4>
                  <p className="text-slate-400 text-sm">Tous les véhicules que vous admirez ici sont disponibles à la location. Passez de l'admiration au pilotage en quelques clics.</p>
                </div>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <img src="https://images.unsplash.com/photo-1542282088-fe8426682b8f?auto=format&fit=crop&q=80&w=600" className="rounded-xl shadow-xl" referrerPolicy="no-referrer" />
            <img src="https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&q=80&w=600" className="rounded-xl shadow-xl mt-8" referrerPolicy="no-referrer" />
          </div>
        </div>

        {/* Pricing & Guided Tours */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="p-8 bg-slate-900 rounded-2xl border border-white/5">
            <h3 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
              <Key className="w-6 h-6 text-blue-500" />
              Tarifs d'entrée
            </h3>
            <div className="space-y-6">
              <div className="flex justify-between items-center p-4 bg-slate-800/50 rounded-xl border border-white/5">
                <div>
                  <h4 className="text-white font-bold">Entrée Standard</h4>
                  <p className="text-slate-400 text-sm">Accès complet à la collection</p>
                </div>
                <span className="text-2xl font-bold text-blue-500">15€</span>
              </div>
              <div className="p-4 bg-blue-500/10 rounded-xl border border-blue-500/20">
                <div className="flex items-center gap-2 text-blue-400 font-bold mb-2">
                  <Zap className="w-4 h-4" />
                  Offre Privilège
                </div>
                <p className="text-slate-300 text-sm">
                  L'entrée est <span className="text-white font-bold uppercase">Gratuite</span> pour tous nos clients ayant réservé une session de <span className="text-white">Simulateur</span> ou un créneau au <span className="text-white">Garage Associatif</span> le jour même.
                </p>
              </div>
            </div>
          </div>

          <div className="p-8 bg-slate-900 rounded-2xl border border-white/5">
            <h3 className="text-2xl font-bold text-white mb-6 flex items-center gap-3">
              <Library className="w-6 h-6 text-blue-500" />
              Visites Guidées
            </h3>
            <p className="text-slate-400 mb-6">
              Plongez dans les anecdotes techniques et historiques de nos modèles les plus prestigieux avec l'un de nos experts.
            </p>
            <ul className="space-y-3 mb-8">
              {[
                'Durée : 1h30',
                'Groupe : Max 6 personnes',
                'Anecdotes exclusives sur la restauration',
                'Accès privilégié à l\'intérieur de certains modèles'
              ].map(item => (
                <li key={item} className="flex items-center gap-3 text-slate-300 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-blue-500" />
                  {item}
                </li>
              ))}
            </ul>
            <button 
              onClick={() => onBook('Visite Guidée Musée')}
              className="w-full py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold transition-all shadow-lg shadow-blue-600/20"
            >
              Réserver une visite (35€ / pers)
            </button>
          </div>
        </div>
      </div>
    </section>
  </motion.div>
);

const LocationsPage = ({ onBook }: { onBook: (service: string) => void }) => (
  <motion.div 
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    className="bg-[#0f172a]"
  >
    <section className="py-24">
      <div className="container mx-auto px-4 text-center">
        <h1 className="text-5xl font-bold text-white mb-6">Nos Locations Premium</h1>
        <p className="text-slate-400 max-w-2xl mx-auto mb-16">
          Prenez le volant des icônes de notre musée. Une expérience de conduite inoubliable vous attend.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-8 max-w-6xl mx-auto">
          {[
            { 
              name: 'Cadillac Escalade 6.2L (2016)', 
              price: '350', 
              img: 'https://images.unsplash.com/photo-1589148625905-0196e0555263?auto=format&fit=crop&q=80&w=800',
              desc: 'Le luxe américain par excellence. Un V8 de 6.2L offrant une puissance et un confort inégalés pour vos trajets en groupe ou en famille.'
            },
            { 
              name: 'Aston Martin V8 Vantage 4.7L (2010)', 
              price: '650', 
              img: 'https://images.unsplash.com/photo-1592198084033-aade902d1aae?auto=format&fit=crop&q=80&w=800',
              desc: 'L\'élégance britannique alliée à la performance pure. Son V8 atmosphérique de 4.7L produit une sonorité envoûtante.'
            },
            { 
              name: 'Lotus 111 S (2003)', 
              price: '280', 
              img: 'https://images.unsplash.com/photo-1544636331-e26879cd4d9b?auto=format&fit=crop&q=80&w=800',
              desc: '"Light is right". Cette Lotus Elise 111S est l\'essence même du plaisir de conduire : légère, agile et communicative.'
            },
            { 
              name: 'Ford Mustang V8 5L Bullitt (2018)', 
              price: '480', 
              img: 'https://images.unsplash.com/photo-1584345604482-8135a2153c3b?auto=format&fit=crop&q=80&w=800',
              desc: 'Une édition spéciale rendant hommage au film culte. Un V8 de 5.0L hurlant, une boîte manuelle et une livrée Dark Highland Green mythique.'
            }
          ].map(car => (
            <div key={car.name} className="bg-slate-900 rounded-2xl overflow-hidden border border-white/5 group flex flex-col">
              <div className="h-64 overflow-hidden">
                <img src={car.img} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" referrerPolicy="no-referrer" />
              </div>
              <div className="p-8 flex-1 flex flex-col text-left">
                <h3 className="text-2xl font-bold text-white mb-3">{car.name}</h3>
                <p className="text-slate-400 text-sm mb-6 leading-relaxed flex-1">
                  {car.desc}
                </p>
                <div className="flex justify-between items-center mb-6 pt-6 border-t border-white/5">
                  <span className="text-slate-500 text-sm uppercase tracking-widest font-bold">À partir de</span>
                  <span className="text-blue-500 font-bold text-2xl">{car.price}€ / jour</span>
                </div>
                <button 
                  onClick={() => onBook(`Location: ${car.name}`)}
                  className="w-full py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold transition-colors shadow-lg shadow-blue-600/20"
                >
                  Réserver ce véhicule
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Insurance & Conditions Section */}
        <div className="mt-24 max-w-4xl mx-auto text-left p-8 bg-slate-800/30 rounded-3xl border border-white/5">
          <h2 className="text-3xl font-bold text-white mb-8 flex items-center gap-3">
            <ShieldCheck className="w-8 h-8 text-blue-500" />
            Conditions de Location & Assurance
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
            <div className="space-y-6">
              <h3 className="text-xl font-bold text-blue-400">Conditions Conducteur</h3>
              <ul className="space-y-4">
                {[
                  'Âge minimum : 25 ans (30 ans pour Aston Martin & Mustang)',
                  'Permis de conduire valide depuis plus de 5 ans',
                  'Pièce d\'identité en cours de validité',
                  'Justificatif de domicile de moins de 3 mois'
                ].map(item => (
                  <li key={item} className="flex items-start gap-3 text-slate-300 text-sm">
                    <CheckCircle2 className="w-5 h-5 text-blue-500 shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-6">
              <h3 className="text-xl font-bold text-blue-400">Assurance & Caution</h3>
              <ul className="space-y-4">
                {[
                  'Assurance tous risques incluse avec franchise',
                  'Caution obligatoire par empreinte bancaire (2500€ à 5000€)',
                  'Kilométrage inclus : 150km / jour',
                  'Assistance 24h/24 et 7j/7 incluse'
                ].map(item => (
                  <li key={item} className="flex items-start gap-3 text-slate-300 text-sm">
                    <CheckCircle2 className="w-5 h-5 text-blue-500 shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  </motion.div>
);

const GarageAssociatifPage = ({ onBook }: { onBook: (service: string, date?: Date) => void }) => (
  <motion.div 
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    className="bg-[#0f172a]"
  >
    {/* Hero Section */}
    <section className="relative h-[60vh] flex items-center overflow-hidden">
      <div className="absolute inset-0">
        <div className="absolute inset-0 bg-gradient-to-r from-[#0f172a] via-[#0f172a]/80 to-transparent z-10"></div>
        <img 
          src="https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&q=80&w=1920" 
          alt="Garage Associatif" 
          className="w-full h-full object-cover"
          referrerPolicy="no-referrer"
        />
      </div>
      <div className="container mx-auto px-4 relative z-20">
        <motion.div 
          initial={{ x: -50, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          className="max-w-2xl"
        >
          <span className="text-blue-500 font-bold tracking-widest uppercase text-sm mb-4 block">Atelier Collaboratif</span>
          <h1 className="text-5xl md:text-6xl font-bold text-white mb-6">Le Garage Associatif</h1>
          <p className="text-slate-300 text-lg mb-8 leading-relaxed">
            Prenez soin de votre véhicule dans un environnement professionnel. Nous mettons à votre disposition tout le matériel nécessaire pour entretenir, réparer ou restaurer votre voiture.
          </p>
          <button 
            onClick={() => onBook('Utilisation du Garage')}
            className="bg-blue-600 hover:bg-blue-500 text-white px-8 py-4 rounded-lg font-bold transition-all shadow-lg shadow-blue-600/20 flex items-center gap-2"
          >
            Réserver un pont
            <ChevronRight className="w-5 h-5" />
          </button>
        </motion.div>
      </div>
    </section>

    {/* Equipment Section */}
    <section className="py-24">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-20 items-center mb-32">
          <div className="space-y-8">
            <div className="inline-flex p-3 bg-blue-500/10 rounded-xl">
              <Hammer className="w-8 h-8 text-blue-500" />
            </div>
            <h2 className="text-4xl font-bold text-white">Matériel Professionnel</h2>
            <p className="text-slate-400 text-lg leading-relaxed">
              Notre atelier est équipé comme un garage standard de haut niveau. Vous y trouverez tout le nécessaire pour intervenir sur votre véhicule en toute autonomie.
            </p>
            <div className="grid grid-cols-2 gap-4">
              {[
                'Ponts élévateurs 4T',
                'Valise diagnostic multi-marques',
                'Démonte-pneus & Équilibreuse',
                'Poste à souder TIG/MIG',
                'Presse hydraulique 20T',
                'Outillage complet Facom'
              ].map(item => (
                <div key={item} className="flex items-center gap-3 text-slate-300 bg-slate-800/50 p-3 rounded-lg border border-white/5">
                  <CheckCircle2 className="w-4 h-4 text-blue-500 shrink-0" />
                  <span className="text-sm">{item}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="relative">
            <div className="absolute -inset-4 bg-blue-500/20 blur-3xl rounded-full"></div>
            <img 
              src="https://images.unsplash.com/photo-1517524206127-48bbd363f3d7?auto=format&fit=crop&q=80&w=1000" 
              alt="Garage Equipment" 
              className="relative rounded-2xl shadow-2xl border border-white/5"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>

        {/* Storage & Pro Assistance */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-32">
          <div className="p-8 bg-slate-900 rounded-2xl border border-white/5 hover:border-blue-500/30 transition-all group">
            <Box className="w-12 h-12 text-blue-500 mb-6 group-hover:scale-110 transition-transform" />
            <h3 className="text-2xl font-bold text-white mb-4">Stockage Sécurisé</h3>
            <p className="text-slate-400 mb-6">
              Besoin de stocker des pièces encombrantes ou du matériel spécifique ? Nous disposons d'une pièce séparée, ventilée et sécurisée sous alarme.
            </p>
            <div className="flex items-center justify-between pt-6 border-t border-white/5">
              <span className="text-sm text-slate-500 uppercase tracking-widest font-bold">À partir de</span>
              <span className="text-blue-500 font-bold text-xl">45€ / mois</span>
            </div>
          </div>

          <div className="p-8 bg-slate-900 rounded-2xl border border-white/5 hover:border-blue-500/30 transition-all group">
            <ShieldCheck className="w-12 h-12 text-blue-500 mb-6 group-hover:scale-110 transition-transform" />
            <h3 className="text-2xl font-bold text-white mb-4">Assistance Pro</h3>
            <p className="text-slate-400 mb-6">
              Un doute sur une manipulation ? Un expert peut vous assister durant vos travaux pour vous guider et garantir la qualité de vos interventions.
            </p>
            <div className="flex items-center justify-between pt-6 border-t border-white/5">
              <span className="text-sm text-slate-500 uppercase tracking-widest font-bold">Optionnelle</span>
              <span className="text-blue-500 font-bold text-xl">+25€ / heure</span>
            </div>
          </div>
        </div>

        {/* Courses Section */}
        <div className="bg-slate-800/30 rounded-3xl p-8 md:p-12 border border-white/5">
          <div className="flex flex-col md:flex-row md:items-center justify-between mb-12 gap-6">
            <div>
              <div className="inline-flex p-3 bg-blue-500/10 rounded-xl mb-4">
                <GraduationCap className="w-8 h-8 text-blue-500" />
              </div>
              <h2 className="text-4xl font-bold text-white mb-4">Formations & Ateliers</h2>
              <p className="text-slate-400 max-w-xl">
                Apprenez les bases de la mécanique ou perfectionnez-vous sur des techniques spécifiques avec nos cours collectifs.
              </p>
            </div>
            <button 
              onClick={() => onBook('Suggérer un cours')}
              className="flex items-center gap-2 text-blue-400 hover:text-blue-300 font-bold transition-colors"
            >
              <Lightbulb className="w-5 h-5" />
              Suggérer un thème
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { title: 'Bases de l\'entretien', date: 'Samedi 13 Avril', actualDate: new Date(2024, 3, 13), desc: 'Vidange, filtres, niveaux et points de contrôle.', price: 65 },
              { title: 'Système de freinage', date: 'Samedi 20 Avril', actualDate: new Date(2024, 3, 20), desc: 'Changement de disques et plaquettes en toute sécurité.', price: 85 },
              { title: 'Diagnostic Électrique', date: 'Samedi 27 Avril', actualDate: new Date(2024, 3, 27), desc: 'Utilisation de la valise et lecture de schémas.', price: 95 }
            ].map((course) => (
              <div key={course.title} className="p-6 bg-slate-900/50 rounded-xl border border-white/5 hover:bg-slate-900 transition-all">
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs text-blue-500 font-bold uppercase tracking-widest">{course.date}</span>
                  <span className="text-white font-bold">{course.price}€</span>
                </div>
                <h4 className="text-xl font-bold text-white mb-3">{course.title}</h4>
                <p className="text-slate-400 text-sm mb-6">{course.desc}</p>
                <button 
                  onClick={() => onBook(`Inscription: ${course.title}`, course.actualDate)}
                  className="text-sm font-bold text-white flex items-center gap-2 group"
                >
                  S'inscrire
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Booking Call to Action */}
        <div className="mt-32 text-center max-w-3xl mx-auto">
          <h2 className="text-4xl font-bold text-white mb-6">Prêt à mettre les mains dans le cambouis ?</h2>
          <p className="text-slate-400 text-lg mb-10">
            Réservez votre créneau d'utilisation du garage dès maintenant. N'oubliez pas de préciser si vous souhaitez l'assistance d'un professionnel.
          </p>
          <button 
            onClick={() => onBook('Utilisation du Garage')}
            className="bg-blue-600 hover:bg-blue-500 text-white px-12 py-5 rounded-xl font-bold text-lg transition-all shadow-xl shadow-blue-600/40"
          >
            Réserver mon créneau
          </button>
        </div>
      </div>
    </section>
  </motion.div>
);

const ContactSection = () => {
  const [formData, setFormData] = useState({ name: '', email: '', message: '' });
  const [isSent, setIsSent] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSent(true);
    setTimeout(() => setIsSent(false), 5000);
    setFormData({ name: '', email: '', message: '' });
  };

  return (
    <section id="contact" className="py-24 bg-[#0f172a]">
      <div className="container mx-auto px-4 max-w-4xl">
        <div className="text-center mb-16">
          <h3 className="font-bold tracking-widest uppercase text-sm text-blue-500 mb-4">Contact</h3>
          <h2 className="text-4xl md:text-5xl font-bold text-white mb-6">Parlons de votre <span className="text-blue-500">passion</span></h2>
          <p className="text-slate-400">Une question ? Un projet ? Notre équipe est à votre écoute.</p>
        </div>

        <div className="bg-slate-900 border border-white/5 rounded-2xl p-8 md:p-12 shadow-2xl">
          {isSent ? (
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="text-center py-12"
            >
              <div className="w-20 h-20 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
                <CheckCircle2 className="w-10 h-10 text-green-500" />
              </div>
              <h3 className="text-2xl font-bold text-white mb-2">Message envoyé !</h3>
              <p className="text-slate-400">Nous vous répondrons dans les plus brefs délais.</p>
            </motion.div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Nom Complet</label>
                  <input 
                    type="text" 
                    required
                    value={formData.name}
                    onChange={e => setFormData({...formData, name: e.target.value})}
                    className="w-full bg-slate-950 border border-white/10 rounded-lg px-4 py-3 text-white focus:border-blue-500 outline-none transition-colors"
                    placeholder="Jean Dupont"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Email</label>
                  <input 
                    type="email" 
                    required
                    value={formData.email}
                    onChange={e => setFormData({...formData, email: e.target.value})}
                    className="w-full bg-slate-950 border border-white/10 rounded-lg px-4 py-3 text-white focus:border-blue-500 outline-none transition-colors"
                    placeholder="jean@example.com"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Message</label>
                <textarea 
                  required
                  rows={5}
                  value={formData.message}
                  onChange={e => setFormData({...formData, message: e.target.value})}
                  className="w-full bg-slate-950 border border-white/10 rounded-lg px-4 py-3 text-white focus:border-blue-500 outline-none transition-colors resize-none"
                  placeholder="Comment pouvons-nous vous aider ?"
                />
              </div>
              <button 
                type="submit"
                className="w-full bg-blue-600 hover:bg-blue-500 text-white py-4 rounded-xl font-bold transition-all shadow-xl shadow-blue-600/20 flex items-center justify-center gap-3"
              >
                <Send className="w-5 h-5" />
                Envoyer le message
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};

const CTA = ({ onBook, onJoin, user }: { onBook: (service: string) => void, onJoin: () => void, user: User | null }) => (
  <section className="py-24 bg-slate-900 border-y border-white/5">
    <div className="container mx-auto px-4 text-center">
      <h2 className="text-3xl md:text-5xl font-bold text-white mb-6">Prêt à rejoindre la communauté ?</h2>
      <p className="text-slate-300 text-lg mb-10 max-w-2xl mx-auto">
        Que vous soyez un constructeur, un coureur ou un admirateur, il y a une place pour vous chez Auto Hub. Visitez-nous dès aujourd'hui ou réservez votre expérience de location en ligne.
      </p>
      <div className="flex flex-wrap justify-center gap-4">
        {!user && (
          <button 
            onClick={onJoin}
            className="bg-slate-100 text-slate-900 px-12 py-5 rounded-lg font-bold text-lg hover:bg-white transition-all shadow-lg"
          >
            Commencer
          </button>
        )}
        <button 
          onClick={() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })}
          className="bg-slate-800 text-white px-12 py-5 rounded-lg font-bold text-lg hover:bg-slate-700 transition-all border border-white/10"
        >
          Contactez-nous
        </button>
      </div>
    </div>
  </section>
);

const Footer = ({ onNavigate }: { onNavigate: (page: Page) => void }) => (
  <footer className="bg-[#0a0f1d] pt-20 pb-10 border-t border-white/5">
    <div className="container mx-auto px-4 md:px-10">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12 mb-16">
        <div className="space-y-6">
          <div className="flex items-center gap-3 text-white cursor-pointer" onClick={() => onNavigate('home')}>
            <Car className="w-8 h-8" />
            <h2 className="text-xl font-bold tracking-tight uppercase">Auto Hub</h2>
          </div>
          <p className="text-slate-400 leading-relaxed">
            La destination de premier choix pour la culture, le style de vie et la performance automobile.
          </p>
          <div className="flex gap-4">
            {[Globe, Mail, Phone].map((Icon, i) => (
              <a key={i} href="#" className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center hover:bg-blue-500 hover:text-white transition-colors">
                <Icon className="w-4 h-4" />
              </a>
            ))}
          </div>
        </div>
        <div>
          <h4 className="font-bold text-white mb-6 text-lg">Services</h4>
          <ul className="space-y-4 text-slate-400">
            {[
              { name: 'Café Lounge', id: 'cafe-lounge' },
              { name: 'Garage Associatif', id: 'garage-associatif' },
              { name: 'Musée Auto', id: 'musee' },
              { name: 'Locations Premium', id: 'locations' }
            ].map((item) => (
              <li key={item.id}>
                <button 
                  onClick={() => onNavigate(item.id as Page)}
                  className="hover:text-blue-400 transition-colors"
                >
                  {item.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="lg:col-span-2">
          <h4 className="font-bold text-white mb-6 text-lg">Newsletter</h4>
          <p className="text-slate-400 mb-4">Restez informé de nos derniers ajouts et événements.</p>
          <div className="flex gap-2 max-w-md">
            <input 
              type="email" 
              placeholder="Votre email" 
              className="flex-1 bg-slate-800 border-none rounded-lg focus:ring-1 focus:ring-blue-500 text-sm text-white px-4 py-3"
            />
            <button className="bg-blue-600 hover:bg-blue-500 text-white p-3 rounded-lg transition-colors">
              <Send className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
      <div className="pt-8 border-t border-white/5 flex flex-col md:flex-row justify-between items-center gap-4 text-sm text-slate-500">
        <p>© 2024 Auto Hub. Tous droits automobiles réservés.</p>
        <div className="flex gap-8">
          <a href="#" className="hover:text-white transition-colors">Politique de confidentialité</a>
          <a href="#" className="hover:text-white transition-colors">Conditions d'utilisation</a>
        </div>
      </div>
    </div>
  </footer>
);

const BookingCard = ({ booking, isPast, onCancel }: { booking: any, isPast?: boolean, onCancel?: (booking: any) => void }) => (
  <motion.div 
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    className={`bg-slate-900 border ${isPast || booking.status === 'cancelled' ? 'border-white/5 opacity-60' : 'border-white/10'} rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-6 transition-all hover:border-blue-500/30`}
  >
    <div className="flex items-center gap-6 w-full sm:w-auto">
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${isPast || booking.status === 'cancelled' ? 'bg-slate-800 text-slate-500' : 'bg-blue-600/20 text-blue-400'}`}>
        <Calendar className="w-6 h-6" />
      </div>
      <div>
        <h4 className="text-lg font-bold text-white mb-1">{booking.serviceName}</h4>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-400">
          <span className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" />
            {format(new Date(booking.date), 'dd MMMM yyyy', { locale: fr })}
          </span>
          <span className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            {booking.slots.join(', ')}
          </span>
        </div>
      </div>
    </div>
    <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end">
      <div className="text-right">
        <div className="text-lg font-bold text-white">{Math.round(booking.amount || 0)}€</div>
        <div className={`text-[10px] font-bold uppercase tracking-widest ${
          booking.status === 'confirmed' ? 'text-emerald-500' : 
          booking.status === 'cancelled' ? 'text-red-500' : 'text-amber-500'
        }`}>
          {booking.status === 'confirmed' ? 'Confirmé' : 
           booking.status === 'cancelled' ? 'Annulé' : 'En attente'}
        </div>
      </div>
      {!isPast && booking.status !== 'cancelled' && (
        <button 
          onClick={() => onCancel?.(booking)}
          className="p-2 text-slate-500 hover:text-red-500 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      )}
    </div>
  </motion.div>
);

const CancelBookingModal = ({ isOpen, onClose, onConfirm, booking }: { isOpen: boolean, onClose: () => void, onConfirm: () => void, booking: any }) => {
  if (!booking) return null;

  const isSimulator = booking.serviceName.toLowerCase().includes('simulateur') || booking.serviceName.toLowerCase().includes('café lounge');
  const message = isSimulator 
    ? "Toute annulation dans un délai de moins de 24h ne sera pas entièrement remboursée pour les simulateurs."
    : "Toute annulation dans un délai de moins de 48h ne sera pas entièrement remboursée pour la location de véhicules, le garage, les cours et les visites guidées.";

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
          />
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="relative w-full max-w-md bg-slate-900 border border-white/10 rounded-2xl p-8 shadow-2xl"
          >
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto mb-4">
                <Clock className="w-8 h-8 text-amber-500" />
              </div>
              <h3 className="text-2xl font-bold text-white mb-2">Annuler la réservation ?</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                {message}
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <button 
                onClick={onConfirm}
                className="w-full bg-red-600 hover:bg-red-500 text-white py-4 rounded-xl font-bold transition-all"
              >
                Confirmer l'annulation
              </button>
              <button 
                onClick={onClose}
                className="w-full bg-slate-800 hover:bg-slate-700 text-white py-4 rounded-xl font-bold transition-all"
              >
                Retour
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

const ProfilePage = ({ user }: { user: User | null }) => {
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [userData, setUserData] = useState<any>(null);
  const [cancelModal, setCancelModal] = useState<{ isOpen: boolean, booking: any }>({ isOpen: false, booking: null });
  const [activeTab, setActiveTab] = useState<'dashboard' | 'settings'>('dashboard');

  // Settings states
  const [newEmail, setNewEmail] = useState(user?.email || '');
  const [newDisplayName, setNewDisplayName] = useState(user?.displayName || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  useEffect(() => {
    if (!user) return;

    const fetchProfileData = async () => {
      setLoading(true);
      try {
        // Fetch user doc
        const userPath = `users/${user.uid}`;
        try {
          const userDoc = await getDoc(doc(db, 'users', user.uid));
          if (userDoc.exists()) {
            setUserData(userDoc.data());
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, userPath);
        }

        // Fetch bookings
        const bookingsPath = 'bookings';
        try {
          const q = query(
            collection(db, bookingsPath),
            where('userId', '==', user.uid),
            orderBy('date', 'desc')
          );
          const querySnapshot = await getDocs(q);
          const bookingsData = querySnapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
          }));
          setBookings(bookingsData);
        } catch (err) {
          handleFirestoreError(err, OperationType.LIST, bookingsPath);
        }
      } catch (error) {
        console.error("Error fetching profile data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchProfileData();
  }, [user]);

  const handleCancelRequest = (booking: any) => {
    setCancelModal({ isOpen: true, booking });
  };

  const confirmCancellation = async () => {
    if (!cancelModal.booking) return;
    
    try {
      const bookingRef = doc(db, 'bookings', cancelModal.booking.id);
      await updateDoc(bookingRef, { status: 'cancelled' });
      
      // Update local state
      setBookings(prev => prev.map(b => b.id === cancelModal.booking.id ? { ...b, status: 'cancelled' } : b));
      setCancelModal({ isOpen: false, booking: null });
    } catch (error) {
      console.error("Error cancelling booking:", error);
      alert("Une erreur est survenue lors de l'annulation.");
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setIsUpdating(true);
    setUpdateMessage(null);

    try {
      // Re-authenticate if password or email is being changed
      if (newPassword || newEmail !== user.email) {
        if (!currentPassword) {
          setUpdateMessage({ type: 'error', text: 'Veuillez saisir votre mot de passe actuel pour confirmer les changements.' });
          setIsUpdating(false);
          return;
        }

        const credential = EmailAuthProvider.credential(user.email!, currentPassword);
        await reauthenticateWithCredential(user, credential);
      }

      // Update Display Name
      if (newDisplayName !== user.displayName) {
        await updateProfile(user, { displayName: newDisplayName });
        await updateDoc(doc(db, 'users', user.uid), { displayName: newDisplayName });
      }

      // Update Email
      if (newEmail !== user.email) {
        await updateEmail(user, newEmail);
        // Also update Firestore
        await updateDoc(doc(db, 'users', user.uid), { email: newEmail });
      }

      // Update Password
      if (newPassword) {
        if (newPassword !== confirmPassword) {
          setUpdateMessage({ type: 'error', text: 'Les mots de passe ne correspondent pas.' });
          setIsUpdating(false);
          return;
        }
        await updatePassword(user, newPassword);
      }

      setUpdateMessage({ type: 'success', text: 'Profil mis à jour avec succès.' });
      setNewPassword('');
      setConfirmPassword('');
      setCurrentPassword('');
    } catch (error: any) {
      console.error("Error updating profile:", error);
      let errorText = "Une erreur est survenue lors de la mise à jour.";
      if (error.code === 'auth/wrong-password') errorText = "Mot de passe actuel incorrect.";
      if (error.code === 'auth/requires-recent-login') errorText = "Veuillez vous reconnecter pour effectuer cette action.";
      setUpdateMessage({ type: 'error', text: errorText });
    } finally {
      setIsUpdating(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
        <Lock className="w-16 h-16 text-slate-700 mb-6" />
        <h2 className="text-2xl font-bold text-white mb-2">Accès Restreint</h2>
        <p className="text-slate-400 mb-8 max-w-md">Veuillez vous connecter pour accéder à votre profil et voir vos réservations.</p>
      </div>
    );
  }

  const upcomingBookings = bookings.filter(b => new Date(b.date) >= startOfDay(new Date()) && b.status !== 'cancelled');
  const pastBookings = bookings.filter(b => new Date(b.date) < startOfDay(new Date()) || b.status === 'cancelled');

  return (
    <div className="min-h-screen bg-[#0a0f1d] py-20">
      <div className="container mx-auto px-4 md:px-10">
        <div className="flex flex-col lg:flex-row gap-12">
          {/* Sidebar / User Info */}
          <div className="lg:w-1/3">
            <motion.div 
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              className="bg-slate-900 border border-white/10 rounded-2xl p-8 sticky top-24"
            >
              <div className="flex flex-col items-center text-center mb-8">
                <div className="w-24 h-24 rounded-full bg-blue-600/20 flex items-center justify-center border-2 border-blue-500/30 mb-4 overflow-hidden">
                  {user.photoURL ? (
                    <img src={user.photoURL} alt={user.displayName || ''} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <UserIcon className="w-10 h-10 text-blue-400" />
                  )}
                </div>
                <h2 className="text-2xl font-bold text-white mb-1">{user.displayName || 'Utilisateur'}</h2>
                <p className="text-slate-400 text-sm mb-4">{user.email}</p>
                <div className="flex gap-2">
                  <span className="px-3 py-1 bg-blue-500/10 text-blue-400 text-[10px] font-bold uppercase tracking-widest rounded-full border border-blue-500/20">
                    {userData?.role || 'Membre'}
                  </span>
                  {userData?.isClubMember && (
                    <span className="px-3 py-1 bg-emerald-500/10 text-emerald-400 text-[10px] font-bold uppercase tracking-widest rounded-full border border-emerald-500/20">
                      Club VIP
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <button 
                  onClick={() => setActiveTab('dashboard')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-all ${activeTab === 'dashboard' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
                >
                  <LayoutDashboard className="w-5 h-5" />
                  Tableau de bord
                </button>
                <button 
                  onClick={() => setActiveTab('settings')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-all ${activeTab === 'settings' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}
                >
                  <Settings className="w-5 h-5" />
                  Paramètres
                </button>
              </div>
            </motion.div>
          </div>

          {/* Main Content */}
          <div className="lg:w-2/3 space-y-12">
            {activeTab === 'dashboard' ? (
              <>
                {/* Stats */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  {[
                    { label: 'Réservations totales', value: bookings.length, icon: Calendar },
                    { label: 'À venir', value: upcomingBookings.length, icon: Clock },
                    { label: 'Passées', value: pastBookings.length, icon: History },
                  ].map((stat, i) => (
                    <motion.div 
                      key={i}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.1 }}
                      className="bg-slate-900 border border-white/10 rounded-2xl p-6"
                    >
                      <stat.icon className="w-6 h-6 text-blue-500 mb-4" />
                      <div className="text-3xl font-bold text-white mb-1">{stat.value}</div>
                      <div className="text-slate-500 text-sm uppercase tracking-wider font-bold">{stat.label}</div>
                    </motion.div>
                  ))}
                </div>

                {/* Bookings List */}
                <div className="space-y-8">
                  <div>
                    <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-3">
                      <Clock className="w-5 h-5 text-blue-500" />
                      Réservations à venir
                    </h3>
                    {loading ? (
                      <div className="space-y-4">
                        {[1, 2].map(i => (
                          <div key={i} className="h-24 bg-slate-900/50 border border-white/5 rounded-2xl animate-pulse" />
                        ))}
                      </div>
                    ) : upcomingBookings.length === 0 ? (
                      <div className="bg-slate-900/50 border border-dashed border-white/10 rounded-2xl p-12 text-center">
                        <p className="text-slate-500">Aucune réservation à venir.</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {upcomingBookings.map((booking) => (
                          <BookingCard key={booking.id} booking={booking} onCancel={handleCancelRequest} />
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-3">
                      <History className="w-5 h-5 text-slate-500" />
                      Historique des réservations
                    </h3>
                    {loading ? (
                      <div className="space-y-4">
                        {[1, 2].map(i => (
                          <div key={i} className="h-24 bg-slate-900/50 border border-white/5 rounded-2xl animate-pulse" />
                        ))}
                      </div>
                    ) : pastBookings.length === 0 ? (
                      <div className="bg-slate-900/50 border border-dashed border-white/10 rounded-2xl p-12 text-center">
                        <p className="text-slate-500">Aucun historique disponible.</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {pastBookings.map((booking) => (
                          <BookingCard key={booking.id} booking={booking} isPast />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-slate-900 border border-white/10 rounded-2xl p-8"
              >
                <h3 className="text-2xl font-bold text-white mb-8 flex items-center gap-3">
                  <Settings className="w-6 h-6 text-blue-500" />
                  Paramètres du compte
                </h3>

                <form onSubmit={handleUpdateProfile} className="space-y-6 max-w-xl">
                  {updateMessage && (
                    <div className={`p-4 rounded-xl border ${updateMessage.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 'bg-red-500/10 border-red-500/20 text-red-400'}`}>
                      {updateMessage.text}
                    </div>
                  )}

                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs text-slate-500 uppercase font-bold tracking-widest mb-2">Nom complet</label>
                      <input 
                        type="text" 
                        value={newDisplayName}
                        onChange={(e) => setNewDisplayName(e.target.value)}
                        className="w-full bg-slate-800 border border-white/5 rounded-xl px-4 py-3 text-white focus:ring-1 focus:ring-blue-500 outline-none transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-slate-500 uppercase font-bold tracking-widest mb-2">Adresse Email</label>
                      <input 
                        type="email" 
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        className="w-full bg-slate-800 border border-white/5 rounded-xl px-4 py-3 text-white focus:ring-1 focus:ring-blue-500 outline-none transition-all"
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs text-slate-500 uppercase font-bold tracking-widest mb-2">Nouveau mot de passe</label>
                        <input 
                          type="password" 
                          placeholder="Laisser vide pour ne pas changer"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="w-full bg-slate-800 border border-white/5 rounded-xl px-4 py-3 text-white focus:ring-1 focus:ring-blue-500 outline-none transition-all"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 uppercase font-bold tracking-widest mb-2">Confirmer le mot de passe</label>
                        <input 
                          type="password" 
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full bg-slate-800 border border-white/5 rounded-xl px-4 py-3 text-white focus:ring-1 focus:ring-blue-500 outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div className="pt-6 border-t border-white/5">
                      <label className="block text-xs text-slate-500 uppercase font-bold tracking-widest mb-2">Mot de passe actuel (requis pour confirmer)</label>
                      <input 
                        type="password" 
                        required={newEmail !== user.email || !!newPassword}
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="w-full bg-slate-800 border border-white/5 rounded-xl px-4 py-3 text-white focus:ring-1 focus:ring-blue-500 outline-none transition-all"
                      />
                    </div>
                  </div>

                  <button 
                    type="submit"
                    disabled={isUpdating}
                    className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white py-4 rounded-xl font-bold transition-all shadow-xl shadow-blue-600/20"
                  >
                    {isUpdating ? 'Mise à jour...' : 'Enregistrer les modifications'}
                  </button>
                </form>
              </motion.div>
            )}
          </div>
        </div>
      </div>

      <CancelBookingModal 
        isOpen={cancelModal.isOpen}
        onClose={() => setCancelModal({ isOpen: false, booking: null })}
        onConfirm={confirmCancellation}
        booking={cancelModal.booking}
      />
    </div>
  );
};

const AuthModal = ({ isOpen, onClose, initialMode }: { isOpen: boolean, onClose: () => void, initialMode: 'login' | 'register' }) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setError('');
  }, [initialMode, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    
    if (mode === 'register' && password.length < 6) {
      setError("Le mot de passe doit contenir au moins 6 caractères");
      return;
    }

    setLoading(true);

    try {
      if (mode === 'register') {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(userCredential.user, { displayName: name });
        
        // Create user doc
        await setDoc(doc(db, 'users', userCredential.user.uid), {
          uid: userCredential.user.uid,
          displayName: name,
          email: email,
          role: 'user',
          isClubMember: false,
          createdAt: new Date().toISOString()
        });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
      onClose();
    } catch (err: any) {
      console.error(err);
      if (err.code === 'auth/operation-not-allowed') {
        setError("La connexion par email n'est pas encore activée. Veuillez utiliser Google ou contacter l'administrateur.");
      } else if (err.code === 'auth/weak-password') {
        setError("Le mot de passe est trop court (minimum 6 caractères).");
      } else if (err.code === 'auth/email-already-in-use') {
        setError("Cet email est déjà utilisé par un autre compte.");
      } else if (err.code === 'auth/invalid-credential') {
        setError("Email ou mot de passe incorrect.");
      } else {
        setError(err.message || "Une erreur est survenue");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      
      // Check if user doc exists, if not create it
      const userDocRef = doc(db, 'users', user.uid);
      const userDoc = await getDoc(userDocRef);
      
      if (!userDoc.exists()) {
        await setDoc(userDocRef, {
          uid: user.uid,
          displayName: user.displayName,
          email: user.email,
          photoURL: user.photoURL,
          role: 'user',
          isClubMember: false,
          createdAt: new Date().toISOString()
        });
      }
      
      onClose();
    } catch (err: any) {
      if (err.code === 'auth/popup-closed-by-user') {
        console.log("Login cancelled by user");
      } else {
        console.error(err);
        setError(err.message || "Une erreur est survenue avec Google");
      }
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
      />
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative w-full max-w-md bg-slate-900 border border-white/10 rounded-2xl p-8 shadow-2xl"
      >
        <button onClick={onClose} className="absolute top-4 right-4 text-slate-400 hover:text-white">
          <X className="w-6 h-6" />
        </button>

        <div className="text-center mb-8">
          <h2 className="text-2xl font-bold text-white mb-2">
            {mode === 'login' ? 'Bon retour !' : 'Rejoindre Auto Hub'}
          </h2>
          <p className="text-slate-400">
            {mode === 'login' ? 'Connectez-vous à votre compte' : 'Créez votre compte en quelques secondes'}
          </p>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-500 text-sm p-4 rounded-lg mb-6">
            {error}
          </div>
        )}

        <div className="space-y-4">
          <button 
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full bg-white text-slate-900 py-3 rounded-xl font-bold transition-all flex items-center justify-center gap-3 hover:bg-slate-100 disabled:opacity-50"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
              <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Continuer avec Google
          </button>

          <div className="relative py-2">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-white/10"></div>
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-slate-900 px-2 text-slate-500">Ou avec email</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Nom Complet</label>
              <input 
                type="text" 
                required
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full bg-slate-950 border border-white/10 rounded-lg px-4 py-3 text-white focus:border-blue-500 outline-none transition-colors"
                placeholder="Jean Dupont"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Email</label>
            <input 
              type="email" 
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="w-full bg-slate-950 border border-white/10 rounded-lg px-4 py-3 text-white focus:border-blue-500 outline-none transition-colors"
              placeholder="jean@example.com"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-widest mb-2">Mot de passe</label>
            <input 
              type="password" 
              required
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="w-full bg-slate-950 border border-white/10 rounded-lg px-4 py-3 text-white focus:border-blue-500 outline-none transition-colors"
              placeholder="••••••••"
            />
          </div>

          <button 
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-500 disabled:bg-blue-600/50 text-white py-4 rounded-xl font-bold transition-all shadow-xl shadow-blue-600/20 flex items-center justify-center gap-3 mt-6"
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
            ) : (
              mode === 'login' ? 'Se connecter' : 'Créer mon compte'
            )}
          </button>
        </form>
        </div>

        <div className="mt-8 text-center">
          <p className="text-slate-400 text-sm">
            {mode === 'login' ? "Vous n'avez pas encore de compte ?" : "Vous avez déjà un compte ?"}
            <button 
              onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
              className="ml-2 text-blue-500 font-bold hover:text-blue-400 transition-colors"
            >
              {mode === 'login' ? "S'inscrire" : "Se connecter"}
            </button>
          </p>
        </div>
      </motion.div>
    </div>
  );
};

export default function App() {
  const [currentPage, setCurrentPage] = useState<Page>('home');
  const [bookingInfo, setBookingInfo] = useState<{service: string, date?: Date} | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [authModal, setAuthModal] = useState<{ isOpen: boolean, mode: 'login' | 'register' }>({ isOpen: false, mode: 'login' });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
      } else {
        setUser(null);
      }
      setIsAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentPage]);

  const handleOpenAuth = (mode: 'login' | 'register') => {
    setAuthModal({ isOpen: true, mode });
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const handleJoinClub = () => {
    if (!user) {
      handleOpenAuth('register');
    } else {
      document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleOpenBooking = (service: string, date?: Date) => {
    setBookingInfo({ service, date });
  };

  const handleNavigate = (page: Page) => {
    setCurrentPage(page);
    window.scrollTo(0, 0);
  };

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-[#0f172a] flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col">
        <Header 
          onNavigate={handleNavigate} 
          currentPage={currentPage} 
          user={user}
          onOpenAuth={handleOpenAuth}
          onLogout={handleLogout}
        />
        
        <main className="flex-1">
          <AnimatePresence mode="wait">
            {currentPage === 'home' ? (
              <motion.div key="home">
                <Hero onBook={handleOpenBooking} />
                <Services onNavigate={handleNavigate} onBook={handleOpenBooking} />
                <MapSection />
                <ContactSection />
                <CTA onBook={handleOpenBooking} onJoin={handleJoinClub} user={user} />
              </motion.div>
            ) : currentPage === 'cafe-lounge' ? (
              <motion.div key="cafe">
                <CafeLoungePage onBook={handleOpenBooking} />
                <CTA onBook={handleOpenBooking} onJoin={handleJoinClub} user={user} />
              </motion.div>
            ) : currentPage === 'garage-associatif' ? (
              <motion.div key="garage">
                <GarageAssociatifPage onBook={handleOpenBooking} />
                <CTA onBook={handleOpenBooking} onJoin={handleJoinClub} user={user} />
              </motion.div>
            ) : currentPage === 'musee' ? (
              <motion.div key="musee">
                <MuseePage onNavigate={handleNavigate} onBook={handleOpenBooking} />
                <CTA onBook={handleOpenBooking} onJoin={handleJoinClub} user={user} />
              </motion.div>
            ) : currentPage === 'locations' ? (
              <motion.div key="locations">
                <LocationsPage onBook={handleOpenBooking} />
                <CTA onBook={handleOpenBooking} onJoin={handleJoinClub} user={user} />
              </motion.div>
            ) : (
              <motion.div key="profile">
                <ProfilePage user={user} />
              </motion.div>
            )}
          </AnimatePresence>
        </main>
        
        <Footer onNavigate={handleNavigate} />

        <BookingModal 
          isOpen={!!bookingInfo} 
          onClose={() => setBookingInfo(null)} 
          serviceName={bookingInfo?.service || ''} 
          fixedDate={bookingInfo?.date}
        />

        <AuthModal 
          isOpen={authModal.isOpen} 
          onClose={() => setAuthModal({ ...authModal, isOpen: false })} 
          initialMode={authModal.mode} 
        />
      </div>
    </ErrorBoundary>
  );
}

