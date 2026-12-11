-- P-4: índices faltantes sobre FKs y filtros calientes.
-- Aditivo y no destructivo: solo CREATE INDEX (sin locks exclusivos largos
-- sobre tablas grandes se podría usar CONCURRENTLY, pero Prisma migrate
-- corre en transacción y CONCURRENTLY no es transaccional).
-- Cubre: EmailVerification.userId, PasswordReset.userId,
-- WorkshopInvitation.workshopId, DealershipInvitation.dealershipId,
-- VehicleTransfer.fromUserId/toUserId, VehicleAccess.userId y
-- VehicleOwnerContact.vehicleId.

CREATE INDEX "email_verifications_user_id_idx" ON "email_verifications"("user_id");

CREATE INDEX "password_resets_user_id_idx" ON "password_resets"("user_id");

CREATE INDEX "workshop_invitations_workshop_id_idx" ON "workshop_invitations"("workshop_id");

CREATE INDEX "dealership_invitations_dealership_id_idx" ON "dealership_invitations"("dealership_id");

CREATE INDEX "vehicle_transfers_from_user_id_idx" ON "vehicle_transfers"("from_user_id");

CREATE INDEX "vehicle_transfers_to_user_id_idx" ON "vehicle_transfers"("to_user_id");

CREATE INDEX "vehicle_accesses_user_id_idx" ON "vehicle_accesses"("user_id");

CREATE INDEX "vehicle_owner_contacts_vehicle_id_idx" ON "vehicle_owner_contacts"("vehicle_id");
