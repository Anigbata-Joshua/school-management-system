-- CreateTable
CREATE TABLE `report_cards` (
    `id` VARCHAR(191) NOT NULL,
    `studentId` VARCHAR(191) NOT NULL,
    `termId` VARCHAR(191) NOT NULL,
    `className` VARCHAR(100) NOT NULL,
    `term1Average` DOUBLE NULL,
    `term2Average` DOUBLE NULL,
    `term3Average` DOUBLE NULL,
    `sessionAverage` DOUBLE NULL,
    `daysPresent` INTEGER NOT NULL DEFAULT 0,
    `daysAbsent` INTEGER NOT NULL DEFAULT 0,
    `daysLate` INTEGER NOT NULL DEFAULT 0,
    `daysExcused` INTEGER NOT NULL DEFAULT 0,
    `teacherRemark` VARCHAR(500) NULL,
    `adminRemark` VARCHAR(500) NULL,
    `promotionStatus` ENUM('PENDING', 'PROMOTED', 'REPEATED', 'GRADUATED') NOT NULL DEFAULT 'PENDING',
    `publishedAt` DATETIME(3) NOT NULL,
    `publishedById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `report_cards_termId_idx`(`termId`),
    UNIQUE INDEX `report_cards_studentId_termId_key`(`studentId`, `termId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `report_card_items` (
    `id` VARCHAR(191) NOT NULL,
    `reportCardId` VARCHAR(191) NOT NULL,
    `subjectCode` VARCHAR(32) NOT NULL,
    `subjectName` VARCHAR(120) NOT NULL,
    `ca` INTEGER NOT NULL,
    `exam` INTEGER NOT NULL,
    `total` INTEGER NOT NULL,
    `grade` VARCHAR(10) NOT NULL,
    `remark` VARCHAR(100) NOT NULL,
    `term1Total` INTEGER NULL,
    `term2Total` INTEGER NULL,
    `term3Total` INTEGER NULL,
    `annualAverage` DOUBLE NULL,

    UNIQUE INDEX `report_card_items_reportCardId_subjectCode_key`(`reportCardId`, `subjectCode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` VARCHAR(191) NOT NULL,
    `actorId` VARCHAR(191) NOT NULL,
    `action` VARCHAR(100) NOT NULL,
    `entityType` VARCHAR(100) NOT NULL,
    `entityId` VARCHAR(191) NOT NULL,
    `beforeJson` JSON NULL,
    `afterJson` JSON NULL,
    `reason` VARCHAR(500) NULL,
    `approvedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_entityType_entityId_idx`(`entityType`, `entityId`),
    INDEX `audit_logs_actorId_idx`(`actorId`),
    INDEX `audit_logs_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `report_cards` ADD CONSTRAINT `report_cards_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `report_cards` ADD CONSTRAINT `report_cards_termId_fkey` FOREIGN KEY (`termId`) REFERENCES `terms`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `report_cards` ADD CONSTRAINT `report_cards_publishedById_fkey` FOREIGN KEY (`publishedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `report_card_items` ADD CONSTRAINT `report_card_items_reportCardId_fkey` FOREIGN KEY (`reportCardId`) REFERENCES `report_cards`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_approvedById_fkey` FOREIGN KEY (`approvedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
