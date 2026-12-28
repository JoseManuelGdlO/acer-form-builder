import { useState, useMemo, useEffect, useCallback, useRef, type ReactNode } from 'react';
import { useFormStore } from '@/hooks/useFormStore';
import { useSubmissionStore } from '@/hooks/useSubmissionStore';
import { useClientStore } from '@/hooks/useClientStore';
import { useGroupStore } from '@/hooks/useGroupStore';
import { useProductStore } from '@/hooks/useProductStore';
import { useHotelStore } from '@/hooks/useHotelStore';
import { useTripStore } from '@/hooks/useTripStore';
import { useStaffStore } from '@/hooks/useStaffStore';
import { useBusTemplateStore } from '@/hooks/useBusTemplateStore';
import { useUserStore } from '@/hooks/useUserStore';
import { useAuth } from '@/contexts/AuthContext';
import { FormList } from '@/components/forms/FormList';
import { FormEditor } from '@/components/forms/FormEditor';
import { ClientList } from '@/components/clients/ClientList';
import { GroupList } from '@/components/groups/GroupList';
import { TripList } from '@/components/trips/TripList';
import { UserList } from '@/components/users/UserList';
import { ChatbotSettings } from '@/components/chatbot/ChatbotSettings';
import { SettingsPage } from '@/components/settings/SettingsPage';
import { PaymentLogsPage } from '@/components/payments/PaymentLogsPage';
import { CommissionsDashboard } from '@/components/commissions/CommissionsDashboard';
import { ProductsList } from '@/components/products/ProductsList';
import { HotelList } from '@/components/hotels/HotelList';
import { HotelFormModal, type HotelFormSaveData } from '@/components/hotels/HotelFormModal';
import { FinanceDashboard } from '@/components/finance/FinanceDashboard';
import { CalendarPage } from '@/components/calendar/CalendarPage';
import { ProductPackageModal } from '@/components/products/ProductPackageModal';
import { ProductConfirmDialog } from '@/components/products/ProductConfirmDialog';
import { CategoryManagerModal } from '@/components/products/CategoryManagerModal';
import { useCategoryStore } from '@/hooks/useCategoryStore';
import type { Category } from '@/types/category';
import { Dashboard } from '@/components/dashboard/Dashboard';
import { ViewAsSelector } from '@/components/admin/ViewAsSelector';
import { AppShell } from '@/components/layout/AppShell';
import type { AppHeaderCta } from '@/components/layout/AppHeader';
import { PermissionGuard } from '@/components/auth/PermissionGuard';
import { type ShellView } from '@/auth/viewPermissions';
import { userSeesAllClients } from '@/auth/userPermissions';
import { QuotesView } from '@/components/quotes/QuotesView';
import { RolesAdminPage } from '@/components/admin/RolesAdminPage';
import { Button } from '@/components/ui/button';
import { User } from '@/types/user';
import { Client, CalendarEvent } from '@/types/form';
import { Product } from '@/types/product';
import type { Hotel } from '@/types/hotel';
import { api } from '@/lib/api';
import { toast } from 'sonner';
import { notifyDeleted, notifyError } from '@/lib/notify';
import { useHeaderGlobalSearch } from '@/hooks/useHeaderGlobalSearch';
import type { HeaderSearchSection } from '@/hooks/useHeaderGlobalSearch';
import { countGroupsInOperation } from '@/lib/groupsInOperation';
import { HEADER_SEARCHABLE_VIEWS } from '@/components/layout/shellNav';

type View = ShellView;

const parseInitialClientNavigation = (): { initialView: View; initialClientId: string | null } => {
  if (typeof window === 'undefined') {
    return { initialView: 'dashboard', initialClientId: null };
  }

  const params = new URLSearchParams(window.location.search);
  const viewParam = params.get('view');
  const clientIdParam = params.get('clientId');

  const fromQuery: View[] = [
    'dashboard',
    'forms',
    'clients',
    'products',
    'hotels',
    'calendar',
    'finance',
    'paymentLogs',
    'commissions',
    'groups',
    'trips',
    'quotes',
    'users',
    'roles',
    'chatbot',
    'settings',
  ];
  if (viewParam && fromQuery.includes(viewParam as View)) {
    return {
      initialView: viewParam as View,
      initialClientId: viewParam === 'clients' ? clientIdParam : null,
    };
  }

  return { initialView: 'dashboard', initialClientId: null };
};

type NotificationSyncEventData = {
  type?: string;
  notificationType?: string;
  notificationData?: { type?: string } | null;
};

const isWhatsappReplyEvent = (eventData: NotificationSyncEventData | null | undefined): boolean => {
  if (!eventData || eventData.type !== 'NOTIFICATIONS_UPDATED') return false;
  if (eventData.notificationType === 'whatsapp_reply' || eventData.notificationType === 'conversation_help') {
    return true;
  }
  return (
    eventData.notificationData?.type === 'whatsapp_reply' ||
    eventData.notificationData?.type === 'conversation_help'
  );
};

/** Normaliza GET /clients/stats (conteos por status real del cliente). */
function normalizeClientStatsPayload(raw: unknown): {
  total: number;
  active: number;
  inactive: number;
  pending: number;
} {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    total: typeof r.total === 'number' ? r.total : 0,
    active: typeof r.active === 'number' ? r.active : 0,
    inactive: typeof r.inactive === 'number' ? r.inactive : 0,
    pending: typeof r.pending === 'number' ? r.pending : 0,
  };
}

const Index = () => {
  const initialNavigation = useMemo(parseInitialClientNavigation, []);
  const [activeView, setActiveView] = useState<View>(initialNavigation.initialView);
  const [viewingAs, setViewingAs] = useState<User | null>(null);
  const [editorHasUnsavedChanges, setEditorHasUnsavedChanges] = useState(false);
  
  const {
    forms,
    currentForm,
    isLoading: formsLoading,
    fetchForms,
    createForm,
    updateForm,
    deleteForm,
    duplicateForm,
    addSection,
    updateSection,
    deleteSection,
    reorderSections,
    addQuestion,
    updateQuestion,
    deleteQuestion,
    reorderQuestions,
    selectForm,
  } = useFormStore();

  const { submissions, fetchSubmissions, getSubmissionStats } = useSubmissionStore();
  const [submissionsReady, setSubmissionsReady] = useState(false);

  const {
    clients,
    pickerClients,
    checklistTemplates,
    pagination: clientPagination,
    fetchClients,
    fetchClientsForPickers,
    createClient: createClientStore,
    updateClient: updateClientStore,
    deleteClient: deleteClientStore,
    getClientStats,
  } = useClientStore();
  const {
    groups,
    fetchGroups,
    createGroup: createGroupStore,
    updateGroup: updateGroupStore,
    deleteGroup: deleteGroupStore,
  } = useGroupStore();
  const {
    products,
    isLoading: productsLoading,
    fetchProducts,
    createProduct,
    updateProduct,
    deleteProduct,
    replaceProducts,
  } = useProductStore();
  const {
    hotels,
    fetchHotels,
    createHotel,
    updateHotel,
    deleteHotel,
  } = useHotelStore();
  const {
    trips,
    invitations,
    changeLog,
    fetchTrips,
    fetchTrip,
    fetchInvitations,
    fetchChangeLog,
    acceptInvitation,
    rejectInvitation,
    createTrip,
    updateTrip,
    deleteTrip,
    addParticipants,
    removeParticipant,
    updateParticipantPickup,
    setSeatAssignment,
    clearSeatAssignment,
    resetSeatAssignments,
    tripFinanceSummary,
    tripIncomes,
    tripExpenses,
    fetchTripFinance,
    deleteTripIncome,
    createTripExpense,
    deleteTripExpense,
    attachTripHotel,
    updateTripHotelBooking,
    detachTripHotel,
    assignTripHotelRoom,
    clearTripHotelRoomAssignment,
  } = useTripStore();
  const {
    staffMembers,
    fetchStaffMembers,
    createStaffMember,
    updateStaffMember,
    deleteStaffMember,
  } = useStaffStore();
  const {
    templates: busTemplates,
    fetchTemplates: fetchBusTemplates,
    createTemplate: createBusTemplateStore,
    updateTemplate: updateBusTemplateStore,
    deleteTemplate: deleteBusTemplateStore,
  } = useBusTemplateStore();
  const [companiesForTripShare, setCompaniesForTripShare] = useState<{ id: string; name: string }[]>([]);
  const { token, can, canAny } = useAuth();
  const { users, fetchUsers } = useUserStore();
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productConfirm, setProductConfirm] = useState<null | {
    product: Product;
    action: 'delete' | 'deactivate' | 'reactivate';
  }>(null);
  const [hotelModalOpen, setHotelModalOpen] = useState(false);
  const [editingHotel, setEditingHotel] = useState<Hotel | null>(null);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [selectedFilterCategories, setSelectedFilterCategories] = useState<string[]>([]);
  const [headerSearch, setHeaderSearch] = useState('');
  const [tripCreateSignal, setTripCreateSignal] = useState(0);
  const pendingTripCreateRef = useRef(false);
  const [focusClientId, setFocusClientId] = useState<string | null>(null);
  const [focusTripId, setFocusTripId] = useState<string | null>(null);
  const [focusQuoteId, setFocusQuoteId] = useState<string | null>(null);
  const [groupsForDashboardReady, setGroupsForDashboardReady] = useState(false);
  const [searchPanelDismissed, setSearchPanelDismissed] = useState(false);
  const [clientListQuery, setClientListQuery] = useState<{
    q?: string;
    status?: 'active' | 'inactive' | 'pending';
    checklistTemplateId?: string;
    checklistMode?: 'completed' | 'not_completed';
    productId?: string;
    branchId?: string;
    assignedUserId?: string;
    page: number;
    limit: number;
  }>({ page: 1, limit: 20 });
  const [dashboardClientStats, setDashboardClientStats] = useState<{
    total: number;
    active: number;
    inactive: number;
    pending: number;
  } | null>(null);
  /** Totales del alcance actual (GET /clients/stats), para nav y pastillas de estado en clientes */
  const [scopeClientStats, setScopeClientStats] = useState<{
    total: number;
    active: number;
    inactive: number;
    pending: number;
  } | null>(null);

  const [tripStats, setTripStats] = useState<{
    upcomingTrips: number;
    departingIn30Days: number;
    totalSeatsUpcoming: number;
    participantCountUpcoming: number;
    occupancyRate: number;
  } | null>(null);
  /** Agenda del dashboard: `null` si no hay `appointments.view` */
  const [dashboardAgenda, setDashboardAgenda] = useState<CalendarEvent[] | null>(null);
  const { categories, fetchCategories, createCategory, updateCategory, deleteCategory } = useCategoryStore();

  const areClientQueriesEqual = (
    a: {
      q?: string;
      status?: 'active' | 'inactive' | 'pending';
      checklistTemplateId?: string;
      checklistMode?: 'completed' | 'not_completed';
      productId?: string;
      branchId?: string;
      assignedUserId?: string;
      page: number;
      limit: number;
    },
    b: {
      q?: string;
      status?: 'active' | 'inactive' | 'pending';
      checklistTemplateId?: string;
      checklistMode?: 'completed' | 'not_completed';
      productId?: string;
      branchId?: string;
      assignedUserId?: string;
      page: number;
      limit: number;
    }
  ) =>
    a.q === b.q &&
    a.status === b.status &&
    a.checklistTemplateId === b.checklistTemplateId &&
    a.checklistMode === b.checklistMode &&
    a.productId === b.productId &&
    a.branchId === b.branchId &&
    a.assignedUserId === b.assignedUserId &&
    a.page === b.page &&
    a.limit === b.limit;

  useEffect(() => {
    // When leaving the editor (or when it isn't mounted), reset the flag.
    if (!currentForm) setEditorHasUnsavedChanges(false);
  }, [currentForm]);

  useEffect(() => {
    if (currentForm && !can('forms.update')) {
      void selectForm(null);
    }
  }, [currentForm, can, selectForm]);

  const handleLoadTripChangeLog = useCallback(
    (tripId: string) => {
      if (token) fetchChangeLog(tripId, token);
    },
    [fetchChangeLog, token]
  );

  useEffect(() => {
    if (!token || !can('session.view_as')) return;
    fetchUsers(token).catch(() => {});
  }, [token, can, fetchUsers]);

  // Load data when component mounts or when token changes
  useEffect(() => {
    if (token) {
      // Load forms
      if (forms.length === 0) {
        fetchForms().catch((error) => {
          console.error('Failed to fetch forms:', error);
        });
      }
      
      // Load submissions
      if (submissions.length === 0) {
        fetchSubmissions()
          .then(() => setSubmissionsReady(true))
          .catch((error) => {
            console.error('Failed to fetch submissions:', error);
            setSubmissionsReady(false);
          });
      } else {
        setSubmissionsReady(true);
      }
      
      // Load clients
      if (clients.length === 0) {
        fetchClients(token, clientListQuery).catch((error) => {
          console.error('Failed to fetch clients:', error);
        });
      }

      // Load products
      if (products.length === 0) {
        fetchProducts(token).catch((error) => {
          console.error('Failed to fetch products:', error);
        });
      }
    }
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load clients (and users for admin assign dropdown) when switching to clients view
  useEffect(() => {
    if (token && activeView === 'clients') {
      fetchClients(token, clientListQuery).catch((error) => {
        console.error('Failed to fetch clients:', error);
      });
      fetchProducts(token).catch((error) => {
        console.error('Failed to fetch products:', error);
      });
      if (canAny(['users.view', 'clients.reassign_advisor'])) {
        fetchUsers(token).catch((error) => {
          console.error('Failed to fetch users:', error);
        });
      }
    }
  }, [activeView, token, clientListQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !token) return;

    const handleServiceWorkerMessage = (event: MessageEvent) => {
      if (!isWhatsappReplyEvent(event.data)) return;
      fetchClients(token, clientListQuery).catch((error) => {
        console.error('Failed to refresh clients after WhatsApp reply:', error);
      });
      fetchSubmissions().catch((error) => {
        console.error('Failed to refresh submissions after WhatsApp reply:', error);
      });
      const aid =
        viewingAs && !userSeesAllClients(viewingAs)
          ? viewingAs.id
          : can('clients.view_all') && clientListQuery.assignedUserId?.trim()
            ? clientListQuery.assignedUserId.trim()
            : undefined;
      getClientStats(token, aid ? { assignedUserId: aid } : undefined)
        .then((raw) => {
          setScopeClientStats(normalizeClientStatsPayload(raw));
        })
        .catch(() => {});
    };

    navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage);
  }, [token, clientListQuery, fetchClients, fetchSubmissions, getClientStats, viewingAs, can]);

  useEffect(() => {
    if (!token || activeView !== 'clients') return;

    const intervalId = window.setInterval(() => {
      fetchClients(token, clientListQuery).catch((error) => {
        console.error('Failed to refresh clients by polling:', error);
      });
      fetchSubmissions().catch((error) => {
        console.error('Failed to refresh submissions by polling:', error);
      });
      const aid =
        viewingAs && !userSeesAllClients(viewingAs)
          ? viewingAs.id
          : can('clients.view_all') && clientListQuery.assignedUserId?.trim()
            ? clientListQuery.assignedUserId.trim()
            : undefined;
      getClientStats(token, aid ? { assignedUserId: aid } : undefined)
        .then((raw) => {
          setScopeClientStats(normalizeClientStatsPayload(raw));
        })
        .catch(() => {});
    }, 60000);

    return () => window.clearInterval(intervalId);
  }, [token, activeView, clientListQuery, fetchClients, fetchSubmissions, getClientStats, viewingAs, can]);

  // Inicio: totales reales (la lista de clientes va paginada; no usar solo clients.length)
  useEffect(() => {
    if (!token || activeView !== 'dashboard') return;
    let cancelled = false;
    const assignedUserId =
      viewingAs && !userSeesAllClients(viewingAs) ? viewingAs.id : undefined;
    getClientStats(token, assignedUserId ? { assignedUserId } : undefined)
      .then((raw) => {
        if (cancelled) return;
        setDashboardClientStats(normalizeClientStatsPayload(raw));
      })
      .catch(() => {
        if (!cancelled) setDashboardClientStats(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token, activeView, viewingAs, getClientStats]);

  useEffect(() => {
    if (!token || activeView !== 'dashboard') return;
    if (!can('trips.view')) {
      setTripStats(null);
      return;
    }
    let cancelled = false;
    api
      .getTripStats(token)
      .then((data) => {
        if (!cancelled) setTripStats(data);
      })
      .catch(() => {
        if (!cancelled) setTripStats(null);
      });
    fetchTrips(token).catch((error) => {
      console.error('Failed to fetch trips for dashboard:', error);
    });
    return () => {
      cancelled = true;
    };
  }, [token, activeView, can, fetchTrips]);

  useEffect(() => {
    if (!token || activeView !== 'dashboard') {
      setGroupsForDashboardReady(false);
      return;
    }
    if (!can('groups.view') || !can('trips.view')) {
      setGroupsForDashboardReady(false);
      return;
    }
    let cancelled = false;
    fetchGroups(token)
      .then(() => {
        if (!cancelled) setGroupsForDashboardReady(true);
      })
      .catch((error) => {
        console.error('Failed to fetch groups for dashboard:', error);
        if (!cancelled) setGroupsForDashboardReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, activeView, can, fetchGroups]);

  useEffect(() => {
    if (!token || activeView !== 'dashboard') return;
    if (!can('appointments.view')) {
      setDashboardAgenda(null);
      return;
    }
    let cancelled = false;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    api
      .getCalendarEvents(today, today, token)
      .then((data) => {
        if (!cancelled) setDashboardAgenda(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setDashboardAgenda([]);
      });
    return () => {
      cancelled = true;
    };
  }, [token, activeView, can]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    const assignedUserIdForStats =
      viewingAs && !userSeesAllClients(viewingAs)
        ? viewingAs.id
        : can('clients.view_all') && clientListQuery.assignedUserId?.trim()
          ? clientListQuery.assignedUserId.trim()
          : undefined;
    getClientStats(token, assignedUserIdForStats ? { assignedUserId: assignedUserIdForStats } : undefined)
      .then((raw) => {
        if (cancelled) return;
        setScopeClientStats(normalizeClientStatsPayload(raw));
      })
      .catch(() => {
        if (!cancelled) setScopeClientStats(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token, viewingAs, clientListQuery.assignedUserId, getClientStats, can]);

  useEffect(() => {
    if (!token) return;
    if (activeView !== 'trips' && activeView !== 'groups' && activeView !== 'quotes') return;
    const opts =
      viewingAs && !userSeesAllClients(viewingAs)
        ? { assignedUserId: viewingAs.id }
        : undefined;
    fetchClientsForPickers(token, opts).catch((error) => {
      console.error('Failed to load clients for trip/group pickers:', error);
    });
  }, [token, activeView, viewingAs, fetchClientsForPickers]);

  // Load products & categories when switching to products view
  useEffect(() => {
    if (token && activeView === 'products') {
      fetchProducts(token).catch((error) => {
        console.error('Failed to fetch products:', error);
      });
      fetchCategories(token).catch((error) => {
        console.error('Failed to fetch categories:', error);
      });
    }
  }, [activeView, token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (token && activeView === 'hotels' && can('hotels.view')) {
      fetchHotels(token).catch((error) => {
        console.error('Failed to fetch hotels:', error);
      });
    }
  }, [activeView, token, can, fetchHotels]);

  useEffect(() => {
    if (!token || activeView !== 'trips' || !can('hotels.view')) return;
    fetchHotels(token).catch(() => {});
  }, [activeView, token, can, fetchHotels]);

  // Load groups when switching to groups view
  useEffect(() => {
    if (token && activeView === 'groups') {
      fetchGroups(token).catch((error) => {
        console.error('Failed to fetch groups:', error);
      });
      if (can('users.view')) {
        fetchUsers(token).catch((error) => {
          console.error('Failed to fetch users:', error);
        });
      }
    }
  }, [activeView, token]); // eslint-disable-line react-hooks/exhaustive-deps

  // Viajes: lista para admin y revisor; invitaciones y plantillas solo admin
  useEffect(() => {
    if (!token || activeView !== 'trips') return;
    if (can('trips.view')) {
      fetchTrips(token).catch((error) => {
        console.error('Failed to fetch trips:', error);
      });
    }
    if (can('users.view')) {
      fetchUsers(token).catch((error) => {
        console.error('Failed to fetch users:', error);
      });
    }
    if (can('trips.office_admin')) {
      fetchInvitations(token).catch((error) => {
        console.error('Failed to fetch invitations:', error);
      });
      fetchGroups(token).catch((error) => {
        console.error('Failed to fetch groups:', error);
      });
      fetchBusTemplates(token).catch((error) => {
        console.error('Failed to fetch bus templates:', error);
      });
      api.getCompaniesForTripShare(token).then((list) => {
        setCompaniesForTripShare(Array.isArray(list) ? list : []);
      }).catch(() => setCompaniesForTripShare([]));
    }
    if (can('trips.participants_manage')) {
      fetchStaffMembers(token).catch((error) => {
        console.error('Failed to fetch staff members:', error);
      });
    }
  }, [activeView, token, can]); // eslint-disable-line react-hooks/exhaustive-deps

  // Wrapper functions to pass token automatically
  const assignedUserIdForClientStats = () =>
    viewingAs && !userSeesAllClients(viewingAs)
      ? viewingAs.id
      : can('clients.view_all') && clientListQuery.assignedUserId?.trim()
        ? clientListQuery.assignedUserId.trim()
        : undefined;

  const createClient = async (clientData: Omit<Client, 'id' | 'createdAt' | 'updatedAt' | 'formsCompleted'>) => {
    if (!token) {
      throw new Error('No token available');
    }
    const created = await createClientStore(token, clientData);
    const aid = assignedUserIdForClientStats();
    getClientStats(token, aid ? { assignedUserId: aid } : undefined)
      .then((raw) => {
        setScopeClientStats(normalizeClientStatsPayload(raw));
      })
      .catch(() => {});
    return created;
  };

  const updateClient = async (clientId: string, updates: Partial<Client>) => {
    if (!token) {
      throw new Error('No token available');
    }
    const result = await updateClientStore(token, clientId, updates);
    const aid = assignedUserIdForClientStats();
    getClientStats(token, aid ? { assignedUserId: aid } : undefined)
      .then((raw) => {
        setScopeClientStats(normalizeClientStatsPayload(raw));
      })
      .catch(() => {});
    return result;
  };

  const deleteClient = async (clientId: string) => {
    if (!token) {
      throw new Error('No token available');
    }
    await deleteClientStore(token, clientId);
    const aid = assignedUserIdForClientStats();
    getClientStats(token, aid ? { assignedUserId: aid } : undefined)
      .then((raw) => {
        setScopeClientStats(normalizeClientStatsPayload(raw));
      })
      .catch(() => {});
  };

  const createGroup = async (data: { title: string; clientIds?: string[] }) => {
    if (!token) throw new Error('No token available');
    return createGroupStore(token, data);
  };
  const updateGroup = async (groupId: string, data: { title?: string; clientIds?: string[] }) => {
    if (!token) throw new Error('No token available');
    return updateGroupStore(token, groupId, data);
  };
  const deleteGroup = async (groupId: string) => {
    if (!token) throw new Error('No token available');
    return deleteGroupStore(token, groupId);
  };

  // Filter clients based on "View As" selection
  const filteredClients = useMemo(() => {
    if (!viewingAs) return clients;
    // Super admins see all, reviewers see only their assigned clients
    if (userSeesAllClients(viewingAs)) return clients;
    return clients.filter(client => client.assignedUserId === viewingAs.id);
  }, [clients, viewingAs]);

  const clientsForTripAndGroupPickers = useMemo(() => {
    if (!viewingAs) return pickerClients;
    if (userSeesAllClients(viewingAs)) return pickerClients;
    return pickerClients.filter((c) => c.assignedUserId === viewingAs.id);
  }, [pickerClients, viewingAs]);

  const filteredClientStats = useMemo(() => {
    let active = 0;
    let inactive = 0;
    let pending = 0;
    for (const c of filteredClients) {
      if (c.status === 'active') active++;
      else if (c.status === 'inactive') inactive++;
      else pending++;
    }
    return {
      total: filteredClients.length,
      active,
      inactive,
      pending,
    };
  }, [filteredClients]);

  const handleClientFiltersChange = useCallback((filters: {
    q?: string;
    status?: 'active' | 'inactive' | 'pending';
    checklistTemplateId?: string;
    checklistMode?: 'completed' | 'not_completed';
    productId?: string;
    branchId?: string;
    assignedUserId?: string;
  }) => {
    setClientListQuery((prev) => {
      const next = { ...prev, ...filters, page: 1 };
      return areClientQueriesEqual(prev, next) ? prev : next;
    });
  }, []);

  const handleClientPageChange = useCallback((page: number) => {
    setClientListQuery((prev) => {
      const next = { ...prev, page };
      return areClientQueriesEqual(prev, next) ? prev : next;
    });
  }, []);

  useEffect(() => {
    if (activeView !== 'clients') return;
    const timeout = window.setTimeout(() => {
      handleClientFiltersChange({ q: headerSearch.trim() || undefined });
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [headerSearch, activeView, handleClientFiltersChange]);

  useEffect(() => {
    if (activeView !== 'clients') return;
    const q = clientListQuery.q ?? '';
    setHeaderSearch((prev) => (prev === q ? prev : q));
  }, [clientListQuery.q, activeView]);

  const handleNavigate = useCallback(
    async (next: View) => {
      // If we're editing a form, the editor view "wins" over activeView in the render tree.
      // Clear currentForm first so the navbar navigation actually takes effect.
      if (currentForm && next !== 'forms') {
        if (editorHasUnsavedChanges) {
          const confirmed = window.confirm('Tienes cambios sin guardar. ¿Estás seguro de que quieres salir?');
          if (!confirmed) return false;
        }

        await selectForm(null);
        if (token) {
          // Refresh the forms list after leaving the editor.
          await fetchForms();
        }
      }

      setActiveView(next);
      return true;
    },
    [currentForm, editorHasUnsavedChanges, selectForm, token, fetchForms]
  );

  useEffect(() => {
    if (activeView !== 'trips') return;
    if (!pendingTripCreateRef.current) return;
    pendingTripCreateRef.current = false;
    setTripCreateSignal((n) => n + 1);
  }, [activeView]);

  const groupsInOperation = useMemo(() => {
    if (!groupsForDashboardReady || !can('groups.view') || !can('trips.view')) return null;
    return countGroupsInOperation(groups, trips);
  }, [groupsForDashboardReady, groups, trips, can]);

  const headerGlobalSearch = useHeaderGlobalSearch({
    query: headerSearch,
    token,
    can,
    canAny,
    trips,
    products,
  });

  useEffect(() => {
    setSearchPanelDismissed(false);
  }, [headerSearch]);

  const handleSearchHit = useCallback(
    (section: HeaderSearchSection, id: string) => {
      setSearchPanelDismissed(true);
      if (section.id === 'clients') {
        setFocusClientId(id);
        void handleNavigate('clients');
        return;
      }
      if (section.id === 'trips') {
        setFocusTripId(id);
        void handleNavigate('trips');
        return;
      }
      if (section.id === 'quotes') {
        setFocusQuoteId(id);
        void handleNavigate('quotes');
        return;
      }
      void handleNavigate(section.view);
    },
    [handleNavigate],
  );

  const handleSearchSeeAll = useCallback(
    (view: View) => {
      setSearchPanelDismissed(true);
      void handleNavigate(view);
    },
    [handleNavigate],
  );

  const searchPanel =
    HEADER_SEARCHABLE_VIEWS.includes(activeView) && headerGlobalSearch.visible && !searchPanelDismissed
      ? {
          visible: true,
          loading: headerGlobalSearch.loading,
          empty: headerGlobalSearch.empty,
          sections: headerGlobalSearch.sections,
          onSelectHit: handleSearchHit,
          onSeeAll: handleSearchSeeAll,
        }
      : null;

  const buildHeaderCta = (view: View): AppHeaderCta | null => {
    if (!(can('trips.create') || can('trips.office_admin'))) return null;
    return {
      label: 'Nuevo viaje',
      onClick: () => {
        if (view === 'trips') {
          setTripCreateSignal((n) => n + 1);
          return;
        }
        pendingTripCreateRef.current = true;
        void handleNavigate('trips').then((ok) => {
          if (!ok) pendingTripCreateRef.current = false;
        });
      },
    };
  };

  const FloatingViewAs = () =>
    can('session.view_as') ? (
      <ViewAsSelector
        users={users}
        viewingAs={viewingAs}
        onSelectUser={setViewingAs}
      />
    ) : null;

  const renderShell = (current: View, body: ReactNode) => (
    <>
      <FloatingViewAs />
      <AppShell
        currentView={current}
        viewingAs={Boolean(viewingAs)}
        onNavigate={handleNavigate}
        clientCount={scopeClientStats?.total ?? null}
        searchValue={headerSearch}
        onSearchChange={setHeaderSearch}
        searchPanel={searchPanel}
        cta={buildHeaderCta(current)}
      >
        {body}
      </AppShell>
    </>
  );

  // Si estamos editando un formulario, mostramos el editor (solo quien puede editar formularios)
  if (currentForm && can('forms.update')) {
    return renderShell(
      'forms',
      <FormEditor
            form={currentForm}
            onBack={async () => {
              await selectForm(null);
              // Reload forms after editing
              if (token) {
                await fetchForms();
              }
            }}
            onUnsavedChangesChange={setEditorHasUnsavedChanges}
            onUpdateForm={async (updates) => {
              await updateForm(currentForm.id, updates);
            }}
            onAddSection={async () => {
              await addSection(currentForm.id);
            }}
            onUpdateSection={async (sectionId, updates) => {
              await updateSection(currentForm.id, sectionId, updates);
            }}
            onDeleteSection={async (sectionId) => {
              await deleteSection(currentForm.id, sectionId);
            }}
            onReorderSections={async (sections) => {
              await reorderSections(currentForm.id, sections);
            }}
            onAddQuestion={async (sectionId, type) => {
              await addQuestion(currentForm.id, sectionId, type);
            }}
            onUpdateQuestion={async (sectionId, questionId, updates) => {
              await updateQuestion(currentForm.id, sectionId, questionId, updates);
            }}
            onDeleteQuestion={async (sectionId, questionId) => {
              await deleteQuestion(currentForm.id, sectionId, questionId);
            }}
            onReorderQuestions={async (sectionId, questions) => {
              await reorderQuestions(currentForm.id, sectionId, questions);
            }}
          />
    );
  }

  // Vista de clientes
  if (activeView === 'clients') {
    return renderShell(
      'clients',
      <ClientList
            clients={filteredClients}
            products={products}
            stats={{
              total: scopeClientStats?.total ?? clientPagination.total,
              ...(scopeClientStats
                ? {
                    active: scopeClientStats.active,
                    inactive: scopeClientStats.inactive,
                    pending: scopeClientStats.pending,
                  }
                : {}),
            }}
            initialClientId={initialNavigation.initialClientId}
            onDelete={deleteClient}
            onCreate={async (data) => { await createClient(data); }}
            onUpdate={async (id, data) => { await updateClient(id, data); }}
            users={users}
            isAdmin={viewingAs ? userSeesAllClients(viewingAs) : can('clients.view_all')}
            pagination={clientPagination}
            initialQuery={clientListQuery}
            onFiltersChange={handleClientFiltersChange}
            onPageChange={handleClientPageChange}
            focusClientId={focusClientId}
            onFocusClientConsumed={() => setFocusClientId(null)}
          />
    );
  }

  // Vista de productos
  if (activeView === 'products') {
    const mapApiProductsToUi = (list: any[]): Product[] => {
      const mapOne = (p: any): Product => ({
        id: p.id,
        parentProductId: p.parentProductId ?? p.parent_product_id ?? null,
        title: p.title,
        description: p.description ?? null,
        requirements: p.requirements ?? null,
        includes: p.includes,
        categories: Array.isArray(p.categories) ? p.categories : [],
        price: Number(p.price),
        imagePath: p.image_path || p.imagePath || null,
        active: !(p.active === false || p.active === 0 || p.active === '0' || p.active === 'false'),
        subproducts: Array.isArray(p.subproducts) ? p.subproducts.map(mapOne) : undefined,
        createdAt: new Date(p.created_at || p.createdAt || Date.now()),
        updatedAt: new Date(p.updated_at || p.updatedAt || Date.now()),
      });
      return (Array.isArray(list) ? list : []).map(mapOne);
    };

    const handleCreate = () => {
      setEditingProduct(null);
      setProductModalOpen(true);
    };

    const handleEdit = (product: Product) => {
      setEditingProduct(product);
      setProductModalOpen(true);
    };

    const runProductConfirm = async () => {
      if (!productConfirm) return;
      if (!token) {
        notifyError('No tienes sesión para esta acción');
        setProductConfirm(null);
        return;
      }
      const { product, action } = productConfirm;
      setProductConfirm(null);
      try {
        if (action === 'delete') {
          await deleteProduct(token, product.id);
          notifyDeleted('Producto eliminado');
          return;
        }
        await updateProduct(token, product.id, { active: action === 'reactivate' });
        toast.success(action === 'reactivate' ? 'Producto reactivado' : 'Producto desactivado');
      } catch (err) {
        const fallback =
          action === 'delete'
            ? 'No se pudo eliminar el producto'
            : action === 'reactivate'
              ? 'No se pudo reactivar el producto'
              : 'No se pudo desactivar el producto';
        const raw = err instanceof Error ? err.message : '';
        const message =
          raw === 'Insufficient permissions'
            ? 'No tienes permiso para hacer esta acción'
            : !raw || raw === 'Internal server error'
              ? fallback
              : raw;
        notifyError(message);
      }
    };

    const toggleFilterCategory = (key: string) => {
      setSelectedFilterCategories(prev =>
        prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
      );
    };

    const applyFilters = async () => {
      if (!token) return;
      if (selectedFilterCategories.length === 0) {
        await fetchProducts(token);
      } else {
        const filtered = await api.getProductsByCategories(selectedFilterCategories, token);
        replaceProducts(mapApiProductsToUi(filtered));
      }
    };

    const clearFilters = async () => {
      if (!token) return;
      setSelectedFilterCategories([]);
      await fetchProducts(token);
    };

    const productQuery = headerSearch.trim().toLowerCase();
    const listedProducts = productQuery
      ? products.filter(
          (p) =>
            p.title.toLowerCase().includes(productQuery) ||
            (p.description ?? '').toLowerCase().includes(productQuery),
        )
      : products;

    return renderShell(
      'products',
      <>
          <ProductsList
            products={listedProducts}
            readOnly={!canAny(['products.create', 'products.update', 'products.delete'])}
            onCreate={handleCreate}
            onEdit={handleEdit}
            onDelete={(product) => setProductConfirm({ product, action: 'delete' })}
            onToggleActive={(product) =>
              setProductConfirm({ product, action: product.active === false ? 'reactivate' : 'deactivate' })
            }
            categories={categories}
            selectedFilterCategories={selectedFilterCategories}
            onToggleFilterCategory={toggleFilterCategory}
            onApplyFilters={applyFilters}
            onClearFilters={clearFilters}
            canManageCategories={canAny(['categories.create', 'categories.update', 'categories.delete'])}
            onManageCategories={() => setCategoryManagerOpen(true)}
            filtersReady={Boolean(token)}
            categoriesMap={categories.reduce<Record<string, Category>>((acc, cat) => {
              acc[cat.key] = cat;
              return acc;
            }, {})}
          />
          <ProductConfirmDialog
            open={productConfirm !== null}
            title={
              productConfirm?.action === 'delete'
                ? '¿Eliminar producto?'
                : productConfirm?.action === 'reactivate'
                  ? '¿Reactivar producto?'
                  : '¿Desactivar producto?'
            }
            description={
              productConfirm?.action === 'delete'
                ? `Se eliminará «${productConfirm.product.title}» y sus subproductos.`
                : productConfirm?.action === 'reactivate'
                  ? `Se reactivará «${productConfirm?.product.title}» y también sus subproductos.`
                  : `Se desactivará «${productConfirm?.product.title}» y también sus subproductos. La cotización no los va a usar.`
            }
            confirmLabel={
              productConfirm?.action === 'delete'
                ? 'Eliminar'
                : productConfirm?.action === 'reactivate'
                  ? 'Reactivar'
                  : 'Desactivar'
            }
            destructive={productConfirm?.action !== 'reactivate'}
            onOpenChange={(open) => {
              if (!open) setProductConfirm(null);
            }}
            onConfirm={() => void runProductConfirm()}
          />
          {canAny(['products.create', 'products.update']) && (
            <>
              <ProductPackageModal
                open={productModalOpen}
                product={editingProduct}
                onClose={() => setProductModalOpen(false)}
                availableCategories={categories}
                onCreate={async (data) => {
                  if (!token) throw new Error('No token available');
                  return createProduct(token, data);
                }}
                onUpdate={async (id, data) => {
                  if (!token) throw new Error('No token available');
                  return updateProduct(token, id, data);
                }}
                onCreateSubproduct={async (parentId, data) => {
                  if (!token) throw new Error('No token available');
                  return createProduct(token, { ...data, parentProductId: parentId });
                }}
                onUpdateSubproduct={async (id, data) => {
                  if (!token) throw new Error('No token available');
                  return updateProduct(token, id, data);
                }}
                onDeleteSubproduct={async (id) => {
                  if (!token) throw new Error('No token available');
                  await deleteProduct(token, id);
                }}
              />
              <CategoryManagerModal
                open={categoryManagerOpen}
                categories={categories}
                onClose={() => setCategoryManagerOpen(false)}
                onCreate={async (data) => {
                  if (!token) throw new Error('No token available');
                  await createCategory(token, data);
                }}
                onUpdate={async (id, data) => {
                  if (!token) throw new Error('No token available');
                  await updateCategory(token, id, data);
                }}
                onDelete={async (id) => {
                  if (!token) throw new Error('No token available');
                  const deleting = categories.find((c) => c.id === id);
                  const deletedKey = deleting?.key;

                  const affectsActiveFilter = deletedKey
                    ? selectedFilterCategories.includes(deletedKey)
                    : false;
                  const nextSelectedFilterCategories = affectsActiveFilter && deletedKey
                    ? selectedFilterCategories.filter((k) => k !== deletedKey)
                    : selectedFilterCategories;

                  await deleteCategory(token, id);

                  if (affectsActiveFilter) {
                    setSelectedFilterCategories(nextSelectedFilterCategories);
                    if (nextSelectedFilterCategories.length === 0) {
                      await fetchProducts(token);
                    } else {
                      const filtered = await api.getProductsByCategories(nextSelectedFilterCategories, token);
                      replaceProducts(mapApiProductsToUi(filtered));
                    }
                  }
                }}
              />
            </>
          )}
      </>
    );
  }

  if (activeView === 'hotels') {
    const handleCreateHotel = () => {
      setEditingHotel(null);
      setHotelModalOpen(true);
    };
    const handleEditHotel = (h: Hotel) => {
      setEditingHotel(h);
      setHotelModalOpen(true);
    };
    const handleDeleteHotel = async (h: Hotel) => {
      if (!token) throw new Error('No token available');
      const confirmed = window.confirm(`¿Eliminar el hotel "${h.name}"?`);
      if (!confirmed) return;
      await deleteHotel(token, h.id);
    };
    const handleSubmitHotel = async (data: HotelFormSaveData) => {
      if (!token) throw new Error('No token available');
      try {
        if (editingHotel) {
          await updateHotel(token, editingHotel.id, data);
        } else {
          await createHotel(token, data);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Error al guardar el hotel');
        throw err;
      }
    };

    return renderShell(
      'hotels',
      <>
          <HotelList
            hotels={hotels}
            readOnly={!canAny(['hotels.create', 'hotels.update', 'hotels.delete'])}
            onCreate={handleCreateHotel}
            onEdit={handleEditHotel}
            onDelete={handleDeleteHotel}
          />
          {canAny(['hotels.create', 'hotels.update']) && (
            <HotelFormModal
              open={hotelModalOpen}
              hotel={editingHotel}
              onClose={() => setHotelModalOpen(false)}
              onSubmit={handleSubmitHotel}
            />
          )}
      </>
    );
  }

  if (activeView === 'calendar') {
    return renderShell('calendar', (
      <CalendarPage
        assignedUserId={viewingAs && !userSeesAllClients(viewingAs) ? viewingAs.id : undefined}
        onOpenClient={(clientId) => {
          setFocusClientId(clientId);
          void handleNavigate('clients');
        }}
      />
    ));
  }

  if (activeView === 'finance') {
    return (
      <PermissionGuard
        anyOf={['finance.view', 'nav.finance.view']}
        fallback={
          <div className="min-h-screen flex items-center justify-center">
            <p className="text-muted-foreground">No tienes permisos para acceder a esta sección</p>
          </div>
        }
      >
        {renderShell(
          'finance',
          <FinanceDashboard
            pickerAssignedUserId={viewingAs && !userSeesAllClients(viewingAs) ? viewingAs.id : undefined}
          />,
        )}
      </PermissionGuard>
    );
  }

  if (activeView === 'paymentLogs') {
    return (
      <PermissionGuard
        anyOf={['payment_logs.view', 'nav.payment_logs.view']}
        fallback={
          <div className="min-h-screen flex items-center justify-center">
            <p className="text-muted-foreground">No tienes permisos para acceder a esta sección</p>
          </div>
        }
      >
        {renderShell('paymentLogs', <PaymentLogsPage />)}
      </PermissionGuard>
    );
  }

  if (activeView === 'commissions') {
    return (
      <PermissionGuard
        anyOf={['commissions.view', 'nav.commissions.view']}
        fallback={
          <div className="min-h-screen flex items-center justify-center">
            <p className="text-muted-foreground">No tienes permisos para acceder a esta sección</p>
          </div>
        }
      >
        {renderShell('commissions', <CommissionsDashboard />)}
      </PermissionGuard>
    );
  }

  if (activeView === 'quotes') {
    return (
      <PermissionGuard
        anyOf={['quotes.view', 'nav.quotes.view']}
        fallback={
          <div className="min-h-screen flex items-center justify-center">
            <p className="text-muted-foreground">No tienes permisos para acceder a esta sección</p>
          </div>
        }
      >
        {renderShell(
          'quotes',
          <QuotesView
            search={headerSearch}
            onSearchChange={setHeaderSearch}
            openQuoteId={focusQuoteId}
            onOpenQuoteConsumed={() => setFocusQuoteId(null)}
          />
        )}
      </PermissionGuard>
    );
  }

  // Vista de grupos
  if (activeView === 'groups') {
    return renderShell(
      'groups',
      <GroupList
            groups={groups}
            availableClients={clientsForTripAndGroupPickers}
            users={can('users.view') ? users : undefined}
            onCreate={async (data) => { await createGroup(data); }}
            onUpdate={async (id, data) => { await updateGroup(id, data); }}
            onDelete={deleteGroup}
          />
    );
  }

  // Vista de viajes (admin y revisor)
  if (activeView === 'trips') {
    if (!can('trips.view')) {
      return (
        <div className="min-h-screen flex items-center justify-center">
          <p className="text-muted-foreground">No tienes permisos para acceder a esta sección.</p>
        </div>
      );
    }
    const tripReviewerMode = !can('trips.office_admin');
    return renderShell(
      'trips',
      <TripList
            reviewerMode={tripReviewerMode}
            trips={trips}
            invitations={invitations}
            availableClients={clientsForTripAndGroupPickers}
            availableStaffMembers={staffMembers}
            companiesForInvite={companiesForTripShare}
            users={can('users.view') ? users : []}
            onCreate={async (data) => {
              await createTrip(token!, data);
            }}
            onUpdate={async (tripId, data) => {
              await updateTrip(token!, tripId, {
                title: data.title,
                destination: data.destination,
                notes: data.notes,
                totalSeats: data.totalSeats,
                busTemplateId: data.busTemplateId,
                invitedCompanyIds: data.invitedCompanyIds,
                departureDate: data.departureDate,
                returnDate: data.returnDate,
                reminderConfig: data.reminderConfig,
              });
              await fetchTrip(tripId, token!);
            }}
            onDelete={async (tripId) => { await deleteTrip(token!, tripId); }}
            onAddParticipants={async (tripId, payload) => { await addParticipants(token!, tripId, payload); await fetchTrip(tripId, token!); }}
            onRemoveParticipant={async (tripId, participantId) => { await removeParticipant(token!, tripId, participantId); await fetchTrip(tripId, token!); }}
            onUpdateParticipantPickup={async (tripId, participantId, pickupLocation) => {
              await updateParticipantPickup(token!, tripId, participantId, pickupLocation);
            }}
            onAcceptInvitation={async (invitationId) => { await acceptInvitation(invitationId, token!); await fetchTrips(token!); await fetchInvitations(token!); }}
            onRejectInvitation={async (invitationId) => { await rejectInvitation(invitationId, token!); await fetchInvitations(token!); }}
            onResetSeatAssignments={async (tripId) => { await resetSeatAssignments(token!, tripId); await fetchTrip(tripId, token!); }}
            onSetSeatAssignment={async (tripId, participantId, seat) => { await setSeatAssignment(token!, tripId, participantId, seat); await fetchTrip(tripId, token!); }}
            onClearSeatAssignment={async (tripId, opts) => { await clearSeatAssignment(token!, tripId, opts); await fetchTrip(tripId, token!); }}
            onUpdateTemplateSeatLabel={async (tripId, templateId, seatId, label) => {
              const t = busTemplates.find((x) => x.id === templateId);
              if (!t?.layout?.floors) return;
              const newLayout = JSON.parse(JSON.stringify(t.layout)) as typeof t.layout;
              for (const floor of newLayout.floors ?? []) {
                for (const el of floor.elements ?? []) {
                  if (el.id === seatId) {
                    el.label = label;
                    break;
                  }
                }
              }
              await updateBusTemplateStore(token!, templateId, { layout: newLayout });
              await fetchTrip(tripId, token!);
            }}
            onLoadChangeLog={handleLoadTripChangeLog}
            onLoadTripFinance={(tripId) => { fetchTripFinance(tripId, token!); }}
            onDeleteTripIncome={async (tripId, incomeId) => { await deleteTripIncome(tripId, incomeId, token!); await fetchTrip(tripId, token!); }}
            onCreateTripExpense={async (tripId, data) => { await createTripExpense(tripId, data, token!); }}
            onDeleteTripExpense={async (tripId, expenseId) => { await deleteTripExpense(tripId, expenseId, token!); }}
            onCreateStaffMember={async (data) => { await createStaffMember(token!, data); }}
            onUpdateStaffMember={async (id, data) => { await updateStaffMember(token!, id, data); }}
            onDeleteStaffMember={async (id) => { await deleteStaffMember(token!, id); }}
            financeSummary={tripFinanceSummary}
            tripIncomes={tripIncomes}
            tripExpenses={tripExpenses}
            onFetchTrip={(tripId) => { fetchTrip(tripId, token!); }}
            busTemplates={busTemplates}
            onCreateBusTemplate={async (data) => { await createBusTemplateStore(token!, data); }}
            onUpdateBusTemplate={async (id, data) => { await updateBusTemplateStore(token!, id, data); }}
            onDeleteBusTemplate={async (id) => { await deleteBusTemplateStore(token!, id); }}
            changeLog={changeLog}
            catalogHotels={can('hotels.view') ? hotels : []}
            onRefreshHotelCatalog={token && can('hotels.view') ? () => fetchHotels(token) : undefined}
            canManageTripHotels={can('trips.participants_manage') && !tripReviewerMode}
            onAttachTripHotel={
              token && can('trips.participants_manage')
                ? async (tripId, data) => {
                    await attachTripHotel(token, tripId, data);
                  }
                : undefined
            }
            onUpdateTripHotel={
              token && can('trips.participants_manage')
                ? async (tripId, tripHotelId, data) => {
                    await updateTripHotelBooking(token, tripId, tripHotelId, data);
                  }
                : undefined
            }
            onDetachTripHotel={
              token && can('trips.participants_manage')
                ? async (tripId, tripHotelId) => {
                    await detachTripHotel(token, tripId, tripHotelId);
                  }
                : undefined
            }
            onAssignTripHotelRoom={
              token && can('trips.participants_manage')
                ? async (tripId, tripHotelId, roomId, participantId) => {
                    await assignTripHotelRoom(token, tripId, tripHotelId, roomId, participantId);
                  }
                : undefined
            }
            onClearTripHotelRoomAssignment={
              token && can('trips.participants_manage')
                ? async (tripId, tripHotelId, roomId, participantId) => {
                    await clearTripHotelRoomAssignment(token, tripId, tripHotelId, roomId, participantId);
                  }
                : undefined
            }
            searchQuery={headerSearch}
            onSearchChange={setHeaderSearch}
            createOpenSignal={tripCreateSignal}
            openTripId={focusTripId}
            onOpenTripConsumed={() => setFocusTripId(null)}
          />
    );
  }

  if (activeView === 'roles') {
    return (
      <PermissionGuard
        anyOf={['roles.view']}
        fallback={
          <div className="min-h-screen flex items-center justify-center">
            <p className="text-muted-foreground">No tienes permisos para acceder a esta sección</p>
          </div>
        }
      >
        {renderShell('roles', <RolesAdminPage />)}
      </PermissionGuard>
    );
  }

  if (activeView === 'users') {
    return (
      <PermissionGuard
        anyOf={['users.view', 'nav.users.view']}
        fallback={
          <div className="min-h-screen flex items-center justify-center">
            <p className="text-muted-foreground">No tienes permisos para acceder a esta sección</p>
          </div>
        }
      >
        {renderShell('users', <UserList />)}
      </PermissionGuard>
    );
  }

  if (activeView === 'chatbot') {
    return (
      <PermissionGuard
        anyOf={['bot_behavior.view', 'nav.chatbot.view']}
        fallback={
          <div className="min-h-screen flex items-center justify-center">
            <p className="text-muted-foreground">No tienes permisos para acceder a esta sección</p>
          </div>
        }
      >
        {renderShell('chatbot', <ChatbotSettings />)}
      </PermissionGuard>
    );
  }

  if (activeView === 'settings') {
    return (
      <PermissionGuard
        anyOf={[
          'nav.settings.view',
          'company_branding.view',
          'branches.view',
          'checklist_templates.view',
          'faqs.view',
        ]}
        fallback={
          <div className="min-h-screen flex items-center justify-center">
            <p className="text-muted-foreground">No tienes permisos para acceder a esta sección</p>
          </div>
        }
      >
        {renderShell('settings', <SettingsPage />)}
      </PermissionGuard>
    );
  }

  // Vista del dashboard
  if (activeView === 'dashboard') {
    const submissionStats = getSubmissionStats();

    return renderShell(
      'dashboard',
      <div className="mx-auto max-w-[1600px] p-4 sm:p-6 lg:p-8">
            <Dashboard
              forms={forms}
              submissions={submissions}
              clients={filteredClients}
              submissionStats={{
                total: submissionStats.total,
                pending: submissionStats.pending,
                reviewed: submissionStats.in_progress,
                completed: submissionStats.completed,
              }}
              clientStats={dashboardClientStats ?? filteredClientStats}
              tripStats={can('trips.view') ? tripStats : null}
              trips={can('trips.view') ? trips : undefined}
              canViewTrips={can('trips.view')}
              groupsInOperation={groupsInOperation}
              agendaEvents={can('appointments.view') ? dashboardAgenda ?? [] : null}
              canViewCalendar={can('nav.calendar.view')}
              onNavigate={handleNavigate}
            />
          </div>
    );
  }

  // Vista de formularios con navegación
  return renderShell(
    'forms',
    <FormList
          forms={forms}
          readOnly={!canAny(['forms.update', 'forms.create', 'forms.delete'])}
          submissions={
            submissionsReady && canAny(['submissions.view_all', 'submissions.view_assigned'])
              ? submissions
              : undefined
          }
          onSelectForm={async (formId) => {
            await selectForm(formId);
          }}
          onDuplicateForm={async (formId) => {
            await duplicateForm(formId);
            if (token) await fetchForms();
          }}
          onCreateForm={async (name, description) => {
            await createForm(name, description);
            if (token) {
              await fetchForms();
            }
          }}
          onDeleteForm={async (formId) => {
            await deleteForm(formId);
            if (token) {
              await fetchForms();
            }
          }}
        />
  );
};

export default Index;
