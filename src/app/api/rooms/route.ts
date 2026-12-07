import { errorResponse, identity, newRoom, readBody, viewResponse } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try { return viewResponse(await newRoom(await identity(request), await readBody(request))); }
  catch (error) { return errorResponse(error); }
}