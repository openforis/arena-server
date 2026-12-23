import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

import { ProcessEnv } from '../processEnv'
import { mapWithConcurrency } from '../utils/promises'

export type S3StorageOptions = {
  bucketName: string
  region: string | undefined
  accessKeyId: string
  secretAccessKey: string
  endpoint?: string
  forcePathStyle?: boolean
}

export type S3FileInfo = {
  key: string
  lastModified?: Date
}

const deleteObjectsBatchSize = 1000 // S3 DeleteObjects accepts at most 1000 keys per request
const deleteObjectsConcurrency = 4

export class S3Storage {
  static fromEnvironment(): S3Storage | null {
    if (!ProcessEnv.fileStorageAwsEnabled) return null

    return new S3Storage({
      bucketName: ProcessEnv.fileStorageAwsS3BucketName!,
      region: ProcessEnv.fileStorageAwsS3BucketRegion,
      accessKeyId: ProcessEnv.fileStorageAwsAccessKey!,
      secretAccessKey: ProcessEnv.fileStorageAwsSecretAccessKey!,
    })
  }

  private readonly client: S3Client

  constructor(private readonly options: S3StorageOptions) {
    this.client = new S3Client({
      region: options.region,
      endpoint: options.endpoint,
      forcePathStyle: options.forcePathStyle,
      credentials: {
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey,
      },
    })
  }

  async putFile(key: string, body: Buffer | Uint8Array | string, contentType?: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucketName,
        Key: key,
        Body: body,
        ContentType: contentType,
      })
    )
  }

  async deleteFile(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.options.bucketName,
        Key: key,
      })
    )
  }

  async listFiles(prefix: string): Promise<S3FileInfo[]> {
    const files: S3FileInfo[] = []
    let continuationToken: string | undefined

    do {
      const command = new ListObjectsV2Command({
        Bucket: this.options.bucketName,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      })
      // sequential: each page request needs the continuation token returned by the previous one
      const response = await this.client.send(command) // NOSONAR

      for (const object of response.Contents ?? []) {
        if (object.Key) {
          files.push({ key: object.Key, lastModified: object.LastModified })
        }
      }

      continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined
    } while (continuationToken)

    return files
  }

  async deleteFiles(keys: string[]): Promise<void> {
    const batches: string[][] = []
    for (let i = 0; i < keys.length; i += deleteObjectsBatchSize) {
      batches.push(keys.slice(i, i + deleteObjectsBatchSize))
    }
    const responses = await mapWithConcurrency(batches, deleteObjectsConcurrency, (batch) =>
      this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.options.bucketName,
          // only the keys that could not be deleted are returned
          Delete: { Objects: batch.map((key) => ({ Key: key })), Quiet: true },
        })
      )
    )
    // DeleteObjects succeeds even when some keys could not be deleted
    const errors = responses.flatMap((response) => response.Errors ?? [])
    if (errors.length > 0) {
      const errorsSummary = errors.map(({ Key, Code, Message }) => `${Key}: ${Code} ${Message}`).join(', ')
      throw new Error(`error deleting ${errors.length} file(s) from S3: ${errorsSummary}`)
    }
  }
}
