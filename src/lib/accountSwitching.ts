import { useSessionServices } from "@/store/useSessionServices";
import { store } from '@/store';
import { tradingApi } from '@/store/api/tradingApi';
import { useAccountStore } from '@/store/useAccountStore';
import { useUIStore } from '@/store/useUIStore';
import { usePracticeStore } from '@/store/usePracticeStore';
import { usePriceStore } from '@/store/usePriceStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { stopPriceSocket } from '@/services/priceSocket';
import { livePositionsSocketService, mobileSocketService } from '@/services/mobileSocket';
import { useOrderFlow } from '@/store/useOrderFlow';
import {useTradeManagement} from '@/store/useTradeManagement';
import { resetServerClock } from '@/lib/serverClock';
import { signalSessions } from '@/lib/webSessionEnd';

export function clearTradingWorkspace() {
  useTradeManagement.getState().reset();
  // Abort reads before replacing credentials. The API also rejects late responses by generation.
  store.dispatch(tradingApi.util.getRunningQueriesThunk()).forEach(q => q.abort());
  store.dispatch(tradingApi.util.resetApiState());
  useSessionServices.getState().clear();
  stopPriceSocket();
  mobileSocketService.stop();
  livePositionsSocketService.stop();
  usePriceStore.setState({ prices: {}, digits: {}, lastReceivedAt: 0, connection: 'disconnected' });
  resetServerClock();
  // An unconfirmed order belongs to the previous account; stop verifying it here.
  useOrderFlow.setState({ verifying: undefined, receipt: undefined, inFlight: false, events:[], last:{key:'',at:0} });
  useUIStore.getState().resetOrderDraft();
  useWorkspaceStore.setState({ selectedTradeId: '', watchlistReveal:null, toasts: [], notificationsOpen:false, alertOpen: false, ticketOpen:false, instrumentPickerOpen:false });
}
export function switchTradingAccount(id: string | 'practice') {
  if (id !== 'practice' && !useAccountStore.getState().accounts.some(a => a.id === id)) return;
  clearTradingWorkspace();
  const accounts = useAccountStore.getState();
  if (id === 'practice') accounts.invalidate();
  else accounts.activate(id);
  usePracticeStore.getState().setMode(id === 'practice' ? 'practice' : 'connected');
  const active = useAccountStore.getState();
  const account = active.accounts.find(a => a.id === active.activeId);
  useUIStore.setState({ isAuthenticated: !!account, tradingAccountNo: account?.username ?? '' });
}
export function disconnectTradingAccount(id: string) {
  signalSessions('logout', [id]);
  if (useAccountStore.getState().activeId === id) switchTradingAccount('practice');
  useAccountStore.getState().remove(id);
  const active = useAccountStore.getState();
  const account = active.accounts.find(a => a.id === active.activeId);
  useUIStore.setState({ isAuthenticated: !!account, tradingAccountNo: account?.username ?? '' });
}
