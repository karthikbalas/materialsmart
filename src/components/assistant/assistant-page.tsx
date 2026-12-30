'use client';
import { MessageSquare, Trash2 } from 'lucide-react';
import { useStore } from '@/state/store';
import { Card, IconButton, Page } from '@/components/ui';
import { date } from '@/lib/format';
import { ChatPanel } from './chat';

export function AssistantPage() {
  const { db, user, loadChat, run, chat, resetChat } = useStore();
  const convs = db.conversations.filter(c => c.userId === user?.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return <Page><h1 className="sr-only">AI construction assistant</h1>
    <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
      <Card className="order-2 p-4 lg:order-1"><h2 className="mb-3 text-sm font-bold">Recent conversations</h2>
        {!user ? <p className="text-sm text-mc-muted">Sign in to keep your conversation history.</p> : !convs.length ? <p className="text-sm text-mc-muted">Your conversations will appear here.</p>
          : <ul className="space-y-1">{convs.map(c => <li key={c.id} className={`flex items-center rounded-xl ${chat.id === c.id ? 'bg-mc-yellowSoft' : 'hover:bg-mc-mist'}`}><button onClick={() => loadChat({ id: c.id, messages: c.messages, state: c.state })} className="flex min-w-0 flex-1 items-center gap-2 p-2.5 text-left"><MessageSquare size={15} className="shrink-0" /><span className="min-w-0"><span className="block truncate text-sm font-medium">{c.messages[0]?.text}</span><span className="text-xs text-mc-muted">{date(c.updatedAt)}</span></span></button><IconButton label="Delete conversation" onClick={() => { if (chat.id === c.id) resetChat(); void run(api => api.remove('conversations', c.id), 'Conversation deleted'); }}><Trash2 size={14} /></IconButton></li>)}</ul>}
      </Card>
      <Card className="order-1 h-[calc(100dvh-220px)] min-h-[520px] overflow-hidden lg:order-2"><ChatPanel full /></Card>
    </div></Page>;
}
