/**
 * A config file that is missing, cannot be loaded, or declares something a
 * check refuses. The CLI prints its message and fails the run, so the message
 * says what to fix and never carries a stack.
 */
class DistCheckConfigError extends Error {
  override readonly name = "DistCheckConfigError"
}

export { DistCheckConfigError }
