import type { Metadata } from "next";
import { getCourierOutForDeliveryOrders } from "@/app/admin/actions";
import CourierPortalClient from "./CourierPortalClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Glova Express · Courier Delivery Portal",
  robots: { index: false, follow: false },
};

export default async function DeliverPortalPage() {
  const { authorized, orders, driverId, driverName } = await getCourierOutForDeliveryOrders();
  return (
    <CourierPortalClient
      initialAuthorized={authorized}
      initialOrders={orders}
      initialDriverId={driverId}
      initialDriverName={driverName}
    />
  );
}
