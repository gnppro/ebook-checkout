import type { Metadata } from 'next';
import { OrderTracker } from '../../../components/order/order-tracker';

export const metadata: Metadata = {
  title: 'Your Order',
  robots: { index: false, follow: false },
};

export default async function OrderPage({
  params,
}: {
  params: Promise<{ orderToken: string }>;
}) {
  const { orderToken } = await params;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-12">
      <h1 className="mb-6 text-center text-2xl font-bold sm:text-3xl">
        Your Order
      </h1>
      <OrderTracker orderToken={orderToken} />
    </main>
  );
}
