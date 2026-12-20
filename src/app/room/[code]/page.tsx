import { Suspense } from "react";
import { RoomScreen } from "@/components/room/RoomScreen";
import { Ball } from "@/components/ui";

export default function RoomPage({ params }: PageProps<"/room/[code]">) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center">
          <Ball className="h-12 w-12 animate-spin" />
        </div>
      }
    >
      <RoomScreen params={params} />
    </Suspense>
  );
}
