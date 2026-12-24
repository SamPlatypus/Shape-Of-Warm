import {useEffect, useState} from 'react';

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 left-4 z-40 px-3 py-1.5 rounded-md bg-[#101C24]/95 border border-[#C9A46A]/45 text-xs text-[#F2C97D] shadow-lg pointer-events-none"
    >
      Offline mode · Playing cached version
    </div>
  );
}
