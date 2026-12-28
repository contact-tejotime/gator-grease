"use client";

import dynamic from "next/dynamic";
import { ChartBodySkeleton } from "./CardSkeletons";

/** The chart library is large, so it loads only on the pages that draw a chart. */
export const McActivityChart = dynamic(() => import("./McActivityChart"), {
  ssr: false,
  loading: () => <ChartBodySkeleton />,
});
