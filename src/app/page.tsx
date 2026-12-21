import { Suspense } from "react";
import { connection } from "next/server";
import { HomeScreen } from "@/components/HomeScreen";
import { DailyCard, DailyCardFallback } from "@/components/daily/DailyCard";
import { utcDateKey } from "@/shared/daily";

async function TodaysDaily() {
  await connection();
  return <DailyCard today={utcDateKey()} />;
}

export default function Home() {
  return (
    <HomeScreen>
      <Suspense fallback={<DailyCardFallback />}>
        <TodaysDaily />
      </Suspense>
    </HomeScreen>
  );
}
