"use client";

import { Suspense, useEffect, useState } from "react";
import { CentralAcompanhamento } from "@/features/scheduling/CentralAcompanhamento";
import { demoRequested } from "@/features/marketing/marketing-demo-data";
import DemoOperationsView from "@/features/marketing/DemoOperationsView";

export default function AgendaAdminPage() {
  // DEMO é isolado do fluxo operacional: jamais chama as APIs da agenda real.
  const [mode,setMode]=useState<"pending"|"demo"|"real">("pending");
  useEffect(()=>{setMode(demoRequested()?"demo":"real");},[]);
  if(mode==="pending")return null;
  if(mode==="demo")return <DemoOperationsView section="agenda"/>;
  return <Suspense fallback={null}><CentralAcompanhamento /></Suspense>;
}
