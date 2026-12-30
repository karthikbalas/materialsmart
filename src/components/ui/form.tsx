'use client';
import { useId, type ReactNode } from 'react';
import { useForm, type DefaultValues, type FieldValues, type Path, type UseFormReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { cx } from '@/lib/format';
import { Button } from './index';

export const rules = {
  text: (l: string, min = 2, max = 120) => z.string().trim().min(min, min <= 1 ? `${l} is required` : `${l} must be at least ${min} characters`).max(max, `${l} is too long`),
  opt: (max = 500) => z.string().trim().max(max, 'Too long'),
  email: z.string().trim().email('Enter a valid email address'),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code'),
  gstin: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a valid 15-character GSTIN'),
  optGstin: z.string().trim().toUpperCase().regex(/^(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])?$/, 'Enter a valid 15-character GSTIN'),
  password: z.string().min(8, 'Use at least 8 characters').max(72).regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number'),
  num: (l: string, min = 0, max = 1e9) => z.number({ error: `${l} is required` }).min(min, `${l} must be at least ${min}`).max(max, `${l} must be at most ${max}`),
};

export interface FieldDef<T> {
  name: Path<T>; label: string; type?: 'text' | 'email' | 'tel' | 'password' | 'number' | 'date' | 'textarea' | 'select' | 'checkbox';
  options?: { value: string; label: string }[]; placeholder?: string; hint?: string; full?: boolean; autoComplete?: string; step?: string; disabled?: boolean;
}

export function useZodForm<T extends FieldValues>(schema: z.ZodType<T, T>, defaultValues: DefaultValues<T>) {
  return useForm<T, unknown, T>({ resolver: zodResolver(schema), defaultValues });
}

export function Field<T extends FieldValues>({ form, def }: { form: UseFormReturn<T, unknown, T>; def: FieldDef<T> }) {
  const id = useId();
  const err = form.getFieldState(def.name, form.formState).error?.message;
  const common = { id, 'aria-invalid': !!err, 'aria-describedby': err || def.hint ? `${id}-d` : undefined, readOnly: def.disabled, placeholder: def.placeholder, autoComplete: def.autoComplete };
  const reg = form.register(def.name, def.type === 'number' ? { valueAsNumber: true } : undefined);
  const note = (err || def.hint) && <p id={`${id}-d`} className={cx('mt-1 text-xs', err ? 'text-mc-danger' : 'text-mc-muted')}>{err || def.hint}</p>;
  if (def.type === 'checkbox') return <div className={def.full ? 'sm:col-span-2' : ''}><label className="flex min-h-[42px] items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-4 w-4 accent-[#171717]" {...reg} />{def.label}</label>{note}</div>;
  return <div className={cx('min-w-0', def.full && 'sm:col-span-2')}>
    <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{def.label}</label>
    {def.type === 'textarea' ? <textarea rows={3} className="input" {...common} {...reg} />
      : def.type === 'select' ? <select className="input" {...common} {...reg}>{def.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
      : <input type={def.type ?? 'text'} step={def.step ?? (def.type === 'number' ? 'any' : undefined)} className="input" {...common} {...reg} />}
    {note}
  </div>;
}

/** Schema-driven form used across account, supplier and admin screens. */
export function SchemaForm<T extends FieldValues>({ schema, fields, defaults, onSubmit, submit = 'Save', cols = 2, children, footer, resetOnDone }: {
  schema: z.ZodType<T, T>; fields: FieldDef<T>[]; defaults: DefaultValues<T>; onSubmit: (v: T) => Promise<unknown> | unknown;
  submit?: string; cols?: 1 | 2; children?: ReactNode; footer?: ReactNode; resetOnDone?: boolean;
}) {
  const form = useZodForm(schema, defaults);
  return <form noValidate onSubmit={form.handleSubmit(async v => { const r = await onSubmit(v); if (resetOnDone && r !== false) form.reset(defaults); })}>
    <div className={cx('grid gap-4', cols === 2 && 'sm:grid-cols-2')}>{fields.map(f => <Field key={f.name} form={form} def={f} />)}</div>
    {children}
    <div className="mt-5 flex flex-wrap items-center gap-3"><Button type="submit" loading={form.formState.isSubmitting} className={cols === 1 ? 'w-full' : ''}>{submit}</Button>{footer}</div>
  </form>;
}
