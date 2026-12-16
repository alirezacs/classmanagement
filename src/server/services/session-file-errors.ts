export class SessionFileError extends Error {
  override readonly name = "SessionFileError";
}

export class SessionFileTooLargeError extends Error {
  override readonly name = "SessionFileTooLargeError";
}

export class SessionFileStorageError extends Error {
  override readonly name = "SessionFileStorageError";
  constructor(message = "Puter storage request failed") {
    super(message);
  }
}
