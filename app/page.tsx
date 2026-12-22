import { Suspense } from "react";
import Planner from "./components/planner";

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center text-sm text-zinc-500">
          Carregando seu plano…
        </div>
      }
    >
      <Planner />
    </Suspense>
  );
}
