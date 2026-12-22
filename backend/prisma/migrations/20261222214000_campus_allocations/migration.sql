CREATE TABLE "hostel_rooms" (
 "id" TEXT PRIMARY KEY,
 "hostelName" TEXT NOT NULL,
 "roomNumber" TEXT NOT NULL,
 "capacity" INTEGER NOT NULL CHECK ("capacity">=1)
);
CREATE UNIQUE INDEX "hostel_rooms_hostelName_roomNumber_key" ON "hostel_rooms"("hostelName","roomNumber");
CREATE TABLE "campus_transport_routes" (
 "id" TEXT PRIMARY KEY,
 "route" TEXT NOT NULL,
 "busNumber" TEXT NOT NULL,
 "driverName" TEXT NOT NULL,
 "driverPhone" TEXT NOT NULL,
 "capacity" INTEGER NOT NULL CHECK ("capacity">=1)
);
CREATE UNIQUE INDEX "campus_transport_routes_route_busNumber_key" ON "campus_transport_routes"("route","busNumber");
ALTER TABLE "hostel_allocations" ADD COLUMN "hostelRoomId" TEXT REFERENCES "hostel_rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transport_allocations" ADD COLUMN "campusRouteId" TEXT REFERENCES "campus_transport_routes"("id") ON DELETE RESTRICT ON UPDATE CASCADE, ADD COLUMN "releasedAt" TIMESTAMP(3);
-- Preserve legacy allocations: initial capacities equal existing occupancy (at least one),
-- so administrators must explicitly increase capacities to admit more students.
INSERT INTO "hostel_rooms"("id","hostelName","roomNumber","capacity")
SELECT 'legacy-'||md5(json_build_array("hostelName","roomNumber")::text),"hostelName","roomNumber",GREATEST(1,COUNT(*) FILTER (WHERE "checkOut" IS NULL))::integer
FROM "hostel_allocations" GROUP BY "hostelName","roomNumber";
UPDATE "hostel_allocations" a SET "hostelRoomId"=r.id FROM "hostel_rooms" r WHERE a."hostelName"=r."hostelName" AND a."roomNumber"=r."roomNumber";
INSERT INTO "campus_transport_routes"("id","route","busNumber","driverName","driverPhone","capacity")
SELECT 'legacy-'||md5(json_build_array("route","busNumber")::text),"route","busNumber",(array_agg("driverName" ORDER BY "updatedAt" DESC,id))[1],(array_agg("driverPhone" ORDER BY "updatedAt" DESC,id))[1],COUNT(*)::integer
FROM "transport_allocations" GROUP BY "route","busNumber";
UPDATE "transport_allocations" a SET "campusRouteId"=r.id FROM "campus_transport_routes" r WHERE a."route"=r."route" AND a."busNumber"=r."busNumber";
CREATE INDEX "hostel_allocations_hostelRoomId_checkOut_idx" ON "hostel_allocations"("hostelRoomId","checkOut");
CREATE INDEX "transport_allocations_campusRouteId_releasedAt_idx" ON "transport_allocations"("campusRouteId","releasedAt");
