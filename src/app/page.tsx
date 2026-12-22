"use client";
import dynamic from "next/dynamic";

const Dashboard = dynamic(() => import("@/p01/App"), { ssr: false });

export default function Page() {
  return <Dashboard />;
}
