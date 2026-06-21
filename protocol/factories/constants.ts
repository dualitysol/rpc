/**
 * @Explaination
 * This file contains constants used in the RPC protocol factories.
 * The main reason why it is factories instead of just capital constants like `const METHOD_NAME_OFFSET = 4`
 * is to provide inline optimization on V8 engine instead of having constant variable lookups
 * that leads to performance overhead because V8 would always try to understand is there some necessarity to keep the reference to the variable or not.
 * @Description
 * These constants are used to define offsets and other fixed values that are essential for
 * the correct functioning of the RPC protocol.
 * By centralizing these constants in one file, we can ensure consistency across the codebase
 * and make it easier to maintain and update these values in the future.
 */

/**
 * This factory gives method name header offset for RPC protocol.
 * @returns {number} offset of method name header
 */
export const getMethodNameOffset = () => 4;
