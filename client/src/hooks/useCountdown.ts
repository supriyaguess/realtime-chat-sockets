import { useEffect, useState } from "react";

// Milliseconds left until `expiresAt`, refreshed every second.
export const useCountdown = (expiresAt: number | undefined): number => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!expiresAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  return expiresAt ? Math.max(0, expiresAt - now) : 0;
};
