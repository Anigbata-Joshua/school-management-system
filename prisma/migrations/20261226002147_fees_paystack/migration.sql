-- CreateTable
CREATE TABLE `fee_items` (
    `id` VARCHAR(191) NOT NULL,
    `termId` VARCHAR(191) NOT NULL,
    `level` ENUM('JSS1', 'JSS2', 'JSS3', 'SS1', 'SS2', 'SS3') NOT NULL,
    `stream` ENUM('ALL', 'SCIENCE', 'ART') NOT NULL DEFAULT 'ALL',
    `name` VARCHAR(150) NOT NULL,
    `amountKobo` BIGINT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `fee_items_termId_level_stream_idx`(`termId`, `level`, `stream`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoices` (
    `id` VARCHAR(191) NOT NULL,
    `invoiceNumber` VARCHAR(64) NOT NULL,
    `studentId` VARCHAR(191) NOT NULL,
    `termId` VARCHAR(191) NOT NULL,
    `totalKobo` BIGINT NOT NULL,
    `paidKobo` BIGINT NOT NULL DEFAULT 0,
    `overpaidKobo` BIGINT NOT NULL DEFAULT 0,
    `status` ENUM('UNPAID', 'PARTIAL', 'PAID', 'VOIDED') NOT NULL DEFAULT 'UNPAID',
    `flaggedForBursar` BOOLEAN NOT NULL DEFAULT false,
    `issuedById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `invoices_invoiceNumber_key`(`invoiceNumber`),
    INDEX `invoices_termId_status_idx`(`termId`, `status`),
    INDEX `invoices_flaggedForBursar_idx`(`flaggedForBursar`),
    UNIQUE INDEX `invoices_studentId_termId_key`(`studentId`, `termId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_items` (
    `id` VARCHAR(191) NOT NULL,
    `invoiceId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `amountKobo` BIGINT NOT NULL,

    INDEX `invoice_items_invoiceId_idx`(`invoiceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` VARCHAR(191) NOT NULL,
    `invoiceId` VARCHAR(191) NOT NULL,
    `reference` VARCHAR(100) NOT NULL,
    `receiptNumber` VARCHAR(64) NULL,
    `method` ENUM('PAYSTACK', 'CASH', 'BANK_TRANSFER', 'REFUND', 'DISPUTE') NOT NULL,
    `channel` VARCHAR(50) NULL,
    `requestedAmountKobo` BIGINT NOT NULL,
    `feeKobo` BIGINT NOT NULL DEFAULT 0,
    `grossAmountKobo` BIGINT NOT NULL DEFAULT 0,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'NGN',
    `status` ENUM('PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'ADJUSTED') NOT NULL DEFAULT 'PENDING',
    `paidAt` DATETIME(3) NULL,
    `recordedById` VARCHAR(191) NULL,
    `proofReference` VARCHAR(120) NULL,
    `notes` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `payments_reference_key`(`reference`),
    UNIQUE INDEX `payments_receiptNumber_key`(`receiptNumber`),
    UNIQUE INDEX `payments_proofReference_key`(`proofReference`),
    INDEX `payments_invoiceId_status_idx`(`invoiceId`, `status`),
    INDEX `payments_status_method_createdAt_idx`(`status`, `method`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `webhook_events` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `dedupeKey` VARCHAR(191) NOT NULL,
    `eventType` VARCHAR(100) NOT NULL,
    `reference` VARCHAR(100) NULL,
    `payloadJson` JSON NOT NULL,
    `status` ENUM('RECEIVED', 'PROCESSED', 'FAILED') NOT NULL DEFAULT 'RECEIVED',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `lastError` TEXT NULL,
    `processedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `webhook_events_dedupeKey_key`(`dedupeKey`),
    INDEX `webhook_events_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `webhook_events_reference_idx`(`reference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `fee_items` ADD CONSTRAINT `fee_items_termId_fkey` FOREIGN KEY (`termId`) REFERENCES `terms`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_termId_fkey` FOREIGN KEY (`termId`) REFERENCES `terms`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_issuedById_fkey` FOREIGN KEY (`issuedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_items` ADD CONSTRAINT `invoice_items_invoiceId_fkey` FOREIGN KEY (`invoiceId`) REFERENCES `invoices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_invoiceId_fkey` FOREIGN KEY (`invoiceId`) REFERENCES `invoices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_recordedById_fkey` FOREIGN KEY (`recordedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
