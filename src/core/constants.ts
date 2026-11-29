/**
 * Core geometric unit conversion constants shared across all duct products,
 * 3D scene rigs, flange builders, and add-ons.
 */
export const MM_TO_M = 0.001;

/**
 * Inward recess depth (mm) of the mid-face TDC/TDF stiffening/gasket groove
 * (recessed from the front mating plane backward toward the duct body).
 * Shared between the integral TDC flange builder and the 4 TDC corner brackets
 * so the bracket front pad sits 100% flush with both flat bands while its
 * insertion legs clear the back of the recessed groove with zero collision.
 */
export const TDC_GROOVE_DEPTH_MM = 2.4;
