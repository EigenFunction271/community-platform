/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as bootstrap from "../bootstrap.js";
import type * as community from "../community.js";
import type * as eventSpace from "../eventSpace.js";
import type * as eventSpaceValidators from "../eventSpaceValidators.js";
import type * as featureAccess from "../featureAccess.js";
import type * as featureValidators from "../featureValidators.js";
import type * as features from "../features.js";
import type * as luma from "../luma.js";
import type * as lumaApi from "../lumaApi.js";
import type * as portable from "../portable.js";
import type * as portableValidators from "../portableValidators.js";
import type * as validators from "../validators.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  bootstrap: typeof bootstrap;
  community: typeof community;
  eventSpace: typeof eventSpace;
  eventSpaceValidators: typeof eventSpaceValidators;
  featureAccess: typeof featureAccess;
  featureValidators: typeof featureValidators;
  features: typeof features;
  luma: typeof luma;
  lumaApi: typeof lumaApi;
  portable: typeof portable;
  portableValidators: typeof portableValidators;
  validators: typeof validators;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
