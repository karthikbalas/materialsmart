import { ApiError } from '@shared/api';
import type { PaymentSheet } from '@shared/http';

interface RzpResponse { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
type RzpWindow = Window & { Razorpay?: new (o: Record<string, unknown>) => { open(): void } };

function load(): Promise<void> {
  if ((window as RzpWindow).Razorpay) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => res();
    s.onerror = () => { s.remove(); rej(new ApiError('Could not load the payment window.', 0)); };
    document.body.appendChild(s);
  });
}

/** Opens Razorpay Checkout. The result is only trusted after the backend verifies the signature. */
export const razorpaySheet: PaymentSheet = async (cfg, p, c) => {
  await load();
  return new Promise((resolve, reject) => {
    new (window as RzpWindow).Razorpay!({
      key: cfg.keyId, order_id: p.reference, amount: Math.round(p.amount * 100), currency: 'INR', name: 'MaterialsCart',
      prefill: { name: c.name, email: c.email, contact: c.phone, method: p.method }, theme: { color: '#FDA900' },
      handler: (r: RzpResponse) => resolve({ razorpayOrderId: r.razorpay_order_id, razorpayPaymentId: r.razorpay_payment_id, razorpaySignature: r.razorpay_signature }),
      modal: { ondismiss: () => reject(new ApiError('Payment was not completed.', 402)) },
    }).open();
  });
};
