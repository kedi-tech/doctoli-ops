import { OrderDetail } from '@/components/order-detail';

/**
 * `params` is a promise in this version of Next, so the segment is resolved
 * here — in a server component — and the interactive console below it stays a
 * client component with a plain string id.
 */
export default async function OrderPage({ params }: PageProps<'/commandes/[id]'>) {
  const { id } = await params;
  return <OrderDetail id={id} />;
}
