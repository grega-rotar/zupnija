/**
 * Importing this module registers every editor action with the engine.
 * Each feature adds exactly one import line for its actions module.
 */
import "server-only";
import "@/lib/mase/actions";
import "@/lib/mase/koledar";
import "@/lib/dogodki/actions";
import "@/lib/verouk/actions";
import "@/lib/bulletin/actions";
import "@/lib/ljudje/actions";
import "@/lib/content/actions";
import "@/lib/forms/actions";
import "@/lib/sacraments/birma";
import "@/lib/koledar/actions";
import "@/lib/groups/engine";
import "@/lib/ljudje/visibility";
import "@/lib/forms/signup";
export * from "./engine";
