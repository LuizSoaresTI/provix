export class StorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageError';
  }
}

export class StorageDesligadoError extends StorageError {
  constructor() {
    super('storage desligado');
    this.name = 'StorageDesligadoError';
  }
}

export class StorageKeyError extends StorageError {
  constructor(message: string) {
    super(message);
    this.name = 'StorageKeyError';
  }
}
