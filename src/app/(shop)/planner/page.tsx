import type { Metadata } from 'next';
import { Planner } from '@/components/assistant/planner';

export const metadata: Metadata = { title: 'Construction material estimator' };

export default function PlannerRoute() {
  return <Planner />;
}
