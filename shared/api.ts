import type {
  AssistantReply, AssistantState, CheckoutInput, CheckoutResult, CollectionName, Collections,
  Delivery, DeliveryUpdate, Payment, NewEntity, Order, OrderAction, RegisterInput, Session, Snapshot,
} from './types';
import type { ProAction, ProResult, ProSnapshot } from './professionals/types';

export class ApiError extends Error {
  constructor(message: string, public status = 400, public code = 'BAD_REQUEST') { super(message); this.name = 'ApiError'; }
}

/**
 * Single contract between clients (web, future React Native) and the data source.
 * HTTP mapping (base: /api/v1), JSON bodies use the camelCase shapes in types.ts:
 *
 *  snapshot            GET    /snapshot                     -> Snapshot (scoped to caller; guests get public catalogue)
 *  create              POST   /{collection}                 NewEntity -> entity
 *  update              PATCH  /{collection}/{id}            partial -> entity
 *  remove              DELETE /{collection}/{id}            -> 204
 *  login               POST   /auth/login                   {email,password} -> Session
 *  register            POST   /auth/register                RegisterInput -> Session
 *  requestOtp          POST   /auth/otp/request             {phone} -> {sent, demoCode?}
 *  verifyOtp           POST   /auth/otp/verify              {phone,code} -> Session
 *  me                  GET    /auth/me                      -> Session | 401
 *  logout              POST   /auth/logout                  -> 204
 *  checkout            POST   /checkout                     CheckoutInput -> CheckoutResult
 *  orderAction         POST   /orders/{id}/actions          OrderAction -> Order
 *  updateDelivery      PATCH  /deliveries/{id}/status       DeliveryUpdate -> Delivery
 *  upload              POST   /uploads                      multipart "file" -> {url}; ?private=true restricts reading to the uploader and reviewers
 *  privateFile         GET    <private upload url>          -> file bytes (bearer token required)
 *  professionals       GET    /professionals                -> ProSnapshot (scoped to caller; guests get published records only)
 *  professionalAction  POST   /professionals/actions        ProAction -> ProResult
 *  assistant           POST   /assistant                    {message,state} -> AssistantReply
 * Errors: {status, code, message}
 */
export interface MaterialsCartApi {
  readonly mode: 'mock' | 'live';
  snapshot(): Promise<Snapshot>;
  create<K extends CollectionName>(c: K, data: NewEntity<K>): Promise<Collections[K]>;
  update<K extends CollectionName>(c: K, id: string, patch: Partial<NewEntity<K>>): Promise<Collections[K]>;
  remove(c: CollectionName, id: string): Promise<void>;
  login(email: string, password: string): Promise<Session>;
  register(input: RegisterInput): Promise<Session>;
  requestOtp(phone: string): Promise<{ sent: boolean; demoCode?: string }>;
  verifyOtp(phone: string, code: string): Promise<Session>;
  me(): Promise<Session | null>;
  logout(): Promise<void>;
  checkout(input: CheckoutInput): Promise<CheckoutResult>;
  orderAction(orderId: string, action: OrderAction): Promise<Order>;
  updateDelivery(deliveryId: string, update: DeliveryUpdate): Promise<Delivery>;
  upload(file: Blob, name: string, opts?: { private?: boolean }): Promise<{ url: string }>;
  privateFile(url: string): Promise<Blob>;
  professionals(): Promise<ProSnapshot>;
  professionalAction(action: ProAction): Promise<ProResult>;
  assistant(message: string, state: AssistantState): Promise<AssistantReply>;
  /** Live mode only: completes an online payment created at checkout. */
  payOnline?(payment: Payment, customer: { name: string; email: string; phone: string }): Promise<Payment>;
}
