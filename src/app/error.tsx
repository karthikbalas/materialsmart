'use client';
import { ErrorState } from '@/components/ui';

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return <div className="flex min-h-[60vh] items-center justify-center"><ErrorState message="This page failed to load. Please try again." retry={reset} /></div>;
}
