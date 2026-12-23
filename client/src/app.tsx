import React, { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";

import Layout from "./components/Layout";
import NotFound from "./pages/NotFound/NotFound";
import StrategyPage from "./pages/strategy";
import { Skeleton } from "@client/src/components/ui/skeleton";

const DataPage = lazy(() => import("./pages/data"));
const BacktestPage = lazy(() => import("./pages/backtest"));
const BacktestDetailPage = lazy(() => import("./pages/backtest-detail"));
const RegressionPage = lazy(() => import("./pages/regression"));
const ComparePage = lazy(() => import("./pages/compare"));

const PageFallback = () => (
  <div className="space-y-5">
    <Skeleton className="h-8 w-48" />
    <Skeleton className="h-4 w-72" />
    <Skeleton className="h-64 w-full" />
  </div>
);

const page = (node: React.ReactNode) => (
  <Suspense fallback={<PageFallback />}>{node}</Suspense>
);

const RoutesComponent = () => {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<StrategyPage />} />
        <Route path="strategy" element={<StrategyPage />} />
        <Route path="data" element={page(<DataPage />)} />
        <Route path="backtest" element={page(<BacktestPage />)} />
        <Route path="backtest/:id" element={page(<BacktestDetailPage />)} />
        <Route path="regression" element={page(<RegressionPage />)} />
        <Route path="compare" element={page(<ComparePage />)} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default RoutesComponent;
