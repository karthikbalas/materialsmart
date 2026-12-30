'use client';
import { useId, useState } from 'react';
import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { z } from 'zod';
import type { MaterialsCartApi } from '@shared/api';
import { getLocation } from '@shared/config';
import type { Address } from '@shared/types';
import { Confirm } from '@/components/orders/shared';
import { Badge, Button, Card, Empty, Modal, PageHeader } from '@/components/ui';
import { Field, rules, useZodForm } from '@/components/ui/form';
import { AddressText, LOCATION_OPTIONS, useAccount, useAction } from './common';

const schema = z.object({
  label: rules.text('Label', 2, 40), name: rules.text('Name'), phone: rules.phone, line1: rules.text('Address', 5, 250),
  locationId: z.string().min(1, 'Choose an area'), city: rules.text('City', 2, 80), state: rules.text('State', 2, 80),
  pincode: rules.pincode, isDefault: z.boolean(),
});

export function useAddresses() {
  const { db, mine } = useAccount();
  return mine(db.addresses).sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
}

async function clearDefaults(api: MaterialsCartApi, list: Address[], keep: string) {
  for (const a of list) if (a.isDefault && a.id !== keep) await api.update('addresses', a.id, { isDefault: false });
}

export function AddressForm({ address, onDone, onCancel }: { address?: Address; onDone: (a: Address) => void; onCancel?: () => void }) {
  const { user, run, locationId } = useAccount();
  const list = useAddresses();
  const id = useId();
  const loc = getLocation(locationId);
  const others = list.filter(a => a.id !== address?.id);
  const form = useZodForm(schema, address
    ? { label: address.label, name: address.name, phone: address.phone, line1: address.line1, locationId: address.locationId, city: address.city, state: address.state, pincode: address.pincode, isDefault: address.isDefault }
    : { label: 'Site', name: user.name, phone: user.phone, line1: '', locationId: loc.id, city: loc.city, state: 'Tamil Nadu', pincode: loc.pincode, isDefault: !list.length });

  const submit = form.handleSubmit(async v => {
    const data = { ...v, isDefault: v.isDefault || !others.length };
    const r = await run(async api => {
      const saved = address ? await api.update('addresses', address.id, data) : await api.create('addresses', { ...data, userId: user.id });
      if (data.isDefault) await clearDefaults(api, others, saved.id);
      else if (address?.isDefault && others[0]) await api.update('addresses', others[0].id, { isDefault: true });
      return saved;
    }, 'Address saved');
    if (r.ok) onDone(r.data);
  });

  return <form noValidate onSubmit={submit}>
    <div className="grid gap-4 sm:grid-cols-2">
      <Field form={form} def={{ name: 'name', label: 'Receiver name', autoComplete: 'name' }} />
      <Field form={form} def={{ name: 'phone', label: 'Mobile number', type: 'tel', autoComplete: 'tel-national' }} />
      <Field form={form} def={{ name: 'line1', label: 'Site or street address', autoComplete: 'street-address', full: true, placeholder: 'Plot no., street, landmark' }} />
      <div className="min-w-0">
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium">Delivery area</label>
        <select id={id} className="input" {...form.register('locationId', { onChange: e => {
          const l = getLocation(e.target.value);
          form.setValue('city', l.city, { shouldValidate: true }); form.setValue('pincode', l.pincode, { shouldValidate: true });
        } })}>{LOCATION_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      </div>
      <Field form={form} def={{ name: 'pincode', label: 'PIN code', autoComplete: 'postal-code' }} />
      <Field form={form} def={{ name: 'city', label: 'City' }} />
      <Field form={form} def={{ name: 'state', label: 'State' }} />
      <Field form={form} def={{ name: 'label', label: 'Label', placeholder: 'Site, Home, Office' }} />
      {others.length > 0 && <div className="self-end"><Field form={form} def={{ name: 'isDefault', label: 'Make this my default address', type: 'checkbox' }} /></div>}
    </div>
    <div className="mt-5 flex flex-wrap gap-3"><Button type="submit" loading={form.formState.isSubmitting}>Save address</Button>{onCancel && <Button variant="outline" onClick={onCancel}>Cancel</Button>}</div>
  </form>;
}

export function AddressesPage() {
  const { run } = useAccount();
  const list = useAddresses();
  const { busy, act } = useAction();
  const [edit, setEdit] = useState<Address | 'new' | null>(null);
  const [del, setDel] = useState<Address | null>(null);
  const add = <Button onClick={() => setEdit('new')}><Plus size={16} />Add address</Button>;

  return <>
    <PageHeader title="Addresses" sub="Saved sites and delivery addresses." action={list.length > 0 && add} />
    {!list.length ? <Card><Empty icon={MapPin} title="No saved addresses" text="Add a delivery address to speed up checkout." action={add} /></Card>
      : <div className="grid gap-4 md:grid-cols-2">{list.map(a => <Card key={a.id} className="flex flex-col p-5">
        <div className="mb-2 flex items-center gap-2"><span className="font-bold">{a.label || 'Address'}</span>{a.isDefault && <Badge tone="green">Default</Badge>}</div>
        <AddressText a={a} />
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          <Button size="sm" variant="outline" onClick={() => setEdit(a)}><Pencil size={13} />Edit</Button>
          {!a.isDefault && <Button size="sm" variant="outline" loading={busy === a.id} disabled={!!busy} onClick={() => act(a.id, async api => { await api.update('addresses', a.id, { isDefault: true }); await clearDefaults(api, list, a.id); }, 'Default address updated')}>Set as default</Button>}
          <Button size="sm" variant="danger" onClick={() => setDel(a)}><Trash2 size={13} />Delete</Button>
        </div>
      </Card>)}</div>}
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === 'new' ? 'Add address' : 'Edit address'}>
      {edit && <AddressForm address={edit === 'new' ? undefined : edit} onDone={() => setEdit(null)} onCancel={() => setEdit(null)} />}
    </Modal>
    <Confirm open={!!del} title="Delete address?" text={`"${del?.label ?? ''}" at ${del?.line1 ?? ''} will be removed. Past orders keep their delivery details.`} confirm="Delete" onClose={() => setDel(null)}
      onConfirm={() => del && run(async api => {
        await api.remove('addresses', del.id);
        const rest = list.find(a => a.id !== del.id);
        if (del.isDefault && rest) await api.update('addresses', rest.id, { isDefault: true });
      }, 'Address deleted')} />
  </>;
}
