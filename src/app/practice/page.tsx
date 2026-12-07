import { PracticeScreen } from "@/components/practice-screen";
import { Suspense } from "react";

export default function PracticePage() { return <Suspense fallback={<div className="loading">Opening practice table...</div>}><PracticeScreen /></Suspense>; }