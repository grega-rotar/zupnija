import { today } from "@/lib/clock";

/** Signups are open now (US-016): switched on and the deadline (if any) not past. */
export const signupOpenNow = (open: boolean, deadline: string | null | undefined, on: string = today()) => open && (!deadline || on <= deadline);
