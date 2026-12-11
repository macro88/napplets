export type ReplyReceipt = {
  profile:'hypergolic.outbox-delivery/1';
  deliveryId:string;
  eventId:string;
  state:'pending'|'delivered'|'rejected'|'unconfirmed'|'cancelled';
};
type DeliveryReader = {version:1; status:(id:string)=>Promise<unknown>};

function deliveryReader():DeliveryReader | undefined {
  const host = (window as Window & {hypergolicOutboxDelivery?:DeliveryReader}).hypergolicOutboxDelivery;
  return host?.version === 1 && typeof host.status === 'function' ? host : undefined;
}
export function newDeliveryId():string | undefined {
  if (!deliveryReader()) return;
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('');
}
export async function readDelivery(id:string):Promise<ReplyReceipt | undefined> {
  const value = await deliveryReader()?.status(id) as Partial<ReplyReceipt>|undefined;
  if (value?.profile !== 'hypergolic.outbox-delivery/1' || value.deliveryId !== id ||
      typeof value.eventId !== 'string' || !/^[a-f0-9]{64}$/.test(value.eventId) ||
      !['pending','delivered','rejected','unconfirmed','cancelled'].includes(value.state ?? '')) return;
  return value as ReplyReceipt;
}
