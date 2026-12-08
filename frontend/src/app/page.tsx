import {Dashboard} from '@/components/Dashboard';
import {ToastProvider} from '@/components/Toasts';

export default function Home() {
  return (
    <ToastProvider>
      <Dashboard />
    </ToastProvider>
  );
}
