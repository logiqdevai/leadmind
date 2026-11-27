import { useMemo, useState } from "react";
import type { Selection } from "@heroui/react";
import { Button, Checkbox, ListBox, Select, Table } from "@heroui/react";
import { MobileCardList } from "@/components/ui/mobile-card-list";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PageSizeSelect } from "@/components/ui/page-size-select";
import { PhoneCall, Trash2 } from "lucide-react";
import { ContactReminderChip } from "@/pages/dashboard/components/contact-reminder-chip";
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { TablePagination } from "@/components/ui/table-pagination";
import { isTableNavInteractiveCell, tableNavInteractiveCellClassName, tableNavRowClassName } from "@/components/ui/table-row-link";
import { LeadStatus } from "@/features/contacts/interfaces/contact.interface";
import type { ContactSortField, SortOrder } from "@/features/contacts/interfaces/contact.interface";
import type { ListMember } from "@/features/contact-lists/interfaces/contact-list.interface";
import { SortableColumnHeader } from "@/components/ui/table-sort-header";
import { STATUS_OPTIONS } from "@/features/contacts/constants/contacts.constants";
import { useUpdateContactStatus } from "@/features/contacts/hooks/use-contacts";
import { useUpdateListMemberStatus } from "@/features/contact-lists/hooks/use-contact-lists";
import { normalizeUrl } from "@/lib/profile";
import {
    ContactTableDetailLink,
    ContactTableNameCell,
    ContactTableQuickViewButton,
} from "@/pages/dashboard/components/contact-stack-viewer";
import { ContactAlsoFoundByHint } from "@/pages/dashboard/components/contact-also-found-by-hint";
import { contactTableColumnClass } from "@/pages/dashboard/components/contact-table-column-classes";
import { cn } from "@/lib/utils";

const listColumnClass = (columnId: string) =>
    columnId === "name" ? "min-w-0 sm:w-[18%] overflow-hidden" : contactTableColumnClass(columnId);

interface PendingStatusSync {
    contactUuid: string;
    /** Which status the user just changed; the other one is offered for syncing. */
    source: "crm" | "list";
    status: LeadStatus;
}

const columnHelper = createColumnHelper<ListMember>();

/** Column ids that support server-side sorting, mapped to the API's sort field. */
const SORT_FIELD_BY_COLUMN: Record<string, ContactSortField> = {
    name: "name",
    company: "company",
    email: "email",
    website: "website",
    status: "status",
    list_status: "list_status",
    called: "called",
    reminder: "reminder",
};

const COLUMN_BY_SORT_FIELD: Partial<Record<ContactSortField, string>> = Object.fromEntries(
    Object.entries(SORT_FIELD_BY_COLUMN).map(([columnId, field]) => [field, columnId]),
);

interface ListMembersTableProps {
    listUuid: string;
    contacts: ListMember[];
    isLoading: boolean;
    isFetching: boolean;
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    onPageChange: (page: number) => void;
    pageSizeValue: string;
    onPageSizeChange: (value: string) => void;
    onContactOpen?: (contactUuid: string) => void;
    selectedKeys: Set<string>;
    onSelectionChange: (keys: Set<string>) => void;
    onDeleteContact?: (contactUuid: string) => void;
    deletePending?: boolean;
    sortBy?: ContactSortField;
    sortOrder?: SortOrder;
    onSortChange: (sortBy: ContactSortField, sortOrder: SortOrder) => void;
}

export function ListMembersTable({
    listUuid,
    contacts,
    isLoading,
    isFetching,
    page,
    pageSize,
    total,
    totalPages,
    onPageChange,
    pageSizeValue,
    onPageSizeChange,
    onContactOpen,
    selectedKeys,
    onSelectionChange,
    onDeleteContact,
    deletePending = false,
    sortBy,
    sortOrder,
    onSortChange,
}: ListMembersTableProps) {
    const updateStatus = useUpdateContactStatus();
    const updateListStatus = useUpdateListMemberStatus();
    const [pendingSync, setPendingSync] = useState<PendingStatusSync | null>(null);

    const columns = useMemo(
        () => [
            columnHelper.accessor((row) => row.name, {
                id: "name",
                header: "Name",
                cell: (info) => {
                    const contact = info.row.original;
                    return (
                        <ContactTableNameCell
                            contactUuid={contact.uuid}
                            name={info.getValue()}
                            onOpen={onContactOpen}
                            wrap
                        />
                    );
                },
            }),
            columnHelper.accessor((row) => row.company, {
                id: "company",
                header: "Company",
                cell: (info) => {
                    const company = info.getValue();
                    if (!company) return "—";
                    return (
                        <span title={company} className="block w-full min-w-0 truncate">
                            {company}
                        </span>
                    );
                },
            }),
            columnHelper.accessor((row) => row.email, {
                id: "email",
                header: "Email",
                cell: (info) => {
                    const email = info.getValue();
                    if (!email) return "—";
                    return (
                        <span title={email} className="block w-full min-w-0 truncate">
                            {email}
                        </span>
                    );
                },
            }),
            columnHelper.accessor((row) => row.website, {
                id: "website",
                header: "Website",
                cell: (info) => {
                    const website = info.getValue()?.trim();
                    if (!website) return "—";
                    const href = normalizeUrl(website);
                    return (
                        <div
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            className="min-w-0"
                        >
                            <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={website}
                                className="text-accent hover:underline truncate block w-full min-w-0"
                            >
                                {website}
                            </a>
                        </div>
                    );
                },
            }),
            columnHelper.accessor((row) => row.call_count, {
                id: "called",
                header: "Called",
                cell: (info) => {
                    const contact = info.row.original;
                    if (contact.call_count <= 0) return <span className="text-muted">—</span>;
                    return (
                        <span
                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success/10 px-1.5 py-0.5 text-[11px] font-medium text-success"
                            title={
                                contact.last_called_at
                                    ? `Last called ${new Date(contact.last_called_at).toLocaleString()}`
                                    : undefined
                            }
                        >
                            <PhoneCall className="size-3" />
                            Called{contact.call_count > 1 ? ` ×${contact.call_count}` : ""}
                        </span>
                    );
                },
            }),
            columnHelper.accessor((row) => row.reminder_count, {
                id: "reminder",
                header: "Reminder",
                cell: (info) => {
                    const contact = info.row.original;
                    if (contact.reminder_count <= 0) return <span className="text-muted">—</span>;
                    return (
                        <ContactReminderChip
                            contactUuid={contact.uuid}
                            count={contact.reminder_count}
                            nextReminderAt={contact.next_reminder_at}
                        />
                    );
                },
            }),
            columnHelper.accessor("status", {
                id: "status",
                header: "CRM status",
                cell: (info) => {
                    const contact = info.row.original;
                    return (
                        <div onClick={(e) => e.stopPropagation()} className="min-w-0">
                            <Select
                                aria-label="CRM status"
                                value={contact.status}
                                onChange={(v) => {
                                    const status = v as LeadStatus;
                                    if (status === contact.status) return;
                                    updateStatus.mutate({ uuid: contact.uuid, status });
                                    if (contact.list_status !== status) {
                                        setPendingSync({ contactUuid: contact.uuid, source: "crm", status });
                                    }
                                }}
                            >
                                <Select.Trigger className="w-full min-w-0 max-w-36">
                                    <Select.Value />
                                    <Select.Indicator />
                                </Select.Trigger>
                                <Select.Popover>
                                    <ListBox>
                                        {STATUS_OPTIONS.map((opt) => (
                                            <ListBox.Item key={opt.id} id={opt.id} textValue={opt.label}>
                                                {opt.label}
                                                <ListBox.ItemIndicator />
                                            </ListBox.Item>
                                        ))}
                                    </ListBox>
                                </Select.Popover>
                            </Select>
                        </div>
                    );
                },
            }),
            columnHelper.accessor("list_status", {
                id: "list_status",
                header: "List status",
                cell: (info) => {
                    const member = info.row.original;
                    return (
                        <div onClick={(e) => e.stopPropagation()} className="min-w-0">
                            <Select
                                aria-label="List status"
                                placeholder="Not set"
                                value={member.list_status || null}
                                onChange={(v) => {
                                    const status = v as LeadStatus;
                                    if (status === member.list_status) return;
                                    updateListStatus.mutate({ listUuid, contactUuid: member.uuid, status });
                                    if (member.status !== status) {
                                        setPendingSync({ contactUuid: member.uuid, source: "list", status });
                                    }
                                }}
                            >
                                <Select.Trigger className="w-full min-w-0 max-w-36">
                                    <Select.Value />
                                    <Select.Indicator />
                                </Select.Trigger>
                                <Select.Popover>
                                    <ListBox>
                                        {STATUS_OPTIONS.map((opt) => (
                                            <ListBox.Item key={opt.id} id={opt.id} textValue={opt.label}>
                                                {opt.label}
                                                <ListBox.ItemIndicator />
                                            </ListBox.Item>
                                        ))}
                                    </ListBox>
                                </Select.Popover>
                            </Select>
                        </div>
                    );
                },
            }),
            columnHelper.display({
                id: "filters",
                header: "Filters",
                cell: (info) => {
                    const hint = <ContactAlsoFoundByHint contact={info.row.original} />;
                    return hint ?? <span className="text-muted">—</span>;
                },
            }),
            columnHelper.display({
                id: "actions",
                header: "",
                cell: (info) => {
                    const contact = info.row.original;

                    return (
                        <div
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => e.stopPropagation()}
                            className="flex justify-end items-center gap-1"
                        >
                            <ContactTableQuickViewButton
                                contactUuid={contact.uuid}
                                contactName={contact.name}
                                onOpen={onContactOpen}
                            />
                            <ContactTableDetailLink
                                contactUuid={contact.uuid}
                                contactName={contact.name}
                                listUuid={listUuid}
                            />
                            {onDeleteContact ? (
                                <Button
                                    size="sm"
                                    variant="tertiary"
                                    className="text-danger"
                                    isDisabled={deletePending}
                                    onPress={() => onDeleteContact(contact.uuid)}
                                    aria-label="Delete contact"
                                >
                                    <Trash2 className="size-3.5" />
                                </Button>
                            ) : null}
                        </div>
                    );
                },
            }),
        ],
        [deletePending, onContactOpen, onDeleteContact, updateStatus, updateListStatus, listUuid],
    );

    const table = useReactTable({
        columns,
        data: contacts,
        getCoreRowModel: getCoreRowModel(),
        getRowId: (row) => row.uuid,
        manualPagination: true,
        pageCount: totalPages,
    });

    const handleSelectionChange = (keys: Selection) => {
        if (keys === "all") {
            onSelectionChange(new Set(contacts.map((c) => c.uuid)));
        } else {
            onSelectionChange(new Set(Array.from(keys, String)));
        }
    };

    const statusLabel = (status: LeadStatus) =>
        STATUS_OPTIONS.find((opt) => opt.id === status)?.label ?? status;

    const handleSyncConfirm = () => {
        if (!pendingSync) return;
        const { contactUuid, source, status } = pendingSync;
        if (source === "crm") {
            updateListStatus.mutate({ listUuid, contactUuid, status });
        } else {
            updateStatus.mutate({ uuid: contactUuid, status });
        }
    };

    return (
        <div className="bg-surface rounded-xl overflow-hidden min-w-0 w-full">
            <ConfirmDialog
                isOpen={pendingSync !== null}
                onOpenChange={(open) => {
                    if (!open) setPendingSync(null);
                }}
                title={pendingSync?.source === "crm" ? "Change the list status too?" : "Change the CRM status too?"}
                description={
                    pendingSync
                        ? `Do you also want to set the ${pendingSync.source === "crm" ? "list" : "CRM"} status to "${statusLabel(pendingSync.status)}"?`
                        : undefined
                }
                confirmLabel="Change both"
                cancelLabel="Only this one"
                onConfirm={handleSyncConfirm}
            />
            <MobileCardList
                table={table}
                isLoading={isLoading}
                primaryColumnId="name"
                skipColumnIds={["filters"]}
                getRowLabel={(row) => row.original.name ?? row.original.email ?? "contact"}
                selectedKeys={selectedKeys}
                onSelectionChange={onSelectionChange}
                emptyState={
                    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-muted">
                        <p className="text-sm">No contacts in this list yet.</p>
                        <p className="text-xs">Use the filters below to find and add contacts.</p>
                    </div>
                }
            />
            <Table>
                <Table.ScrollContainer className="hidden w-full max-w-full overflow-x-hidden md:block">
                    <Table.Content
                        aria-label="List members"
                        className="w-full table-fixed"
                        selectionMode="multiple"
                        selectionBehavior="toggle"
                        selectedKeys={selectedKeys}
                        onSelectionChange={handleSelectionChange}
                        sortDescriptor={
                            sortBy && COLUMN_BY_SORT_FIELD[sortBy]
                                ? {
                                      column: COLUMN_BY_SORT_FIELD[sortBy]!,
                                      direction: sortOrder === "desc" ? "descending" : "ascending",
                                  }
                                : undefined
                        }
                        onSortChange={(descriptor) => {
                            const field = SORT_FIELD_BY_COLUMN[String(descriptor.column)];
                            if (field) onSortChange(field, descriptor.direction === "descending" ? "desc" : "asc");
                        }}
                    >
                        <Table.Header>
                            <Table.Column className="pr-0 w-10">
                                <Checkbox aria-label="Select all" slot="selection">
                                    <Checkbox.Control>
                                        <Checkbox.Indicator />
                                    </Checkbox.Control>
                                </Checkbox>
                            </Table.Column>
                            {table.getHeaderGroups()[0]!.headers.map((header) => {
                                const isSortable = header.id in SORT_FIELD_BY_COLUMN;
                                const headerContent = flexRender(header.column.columnDef.header, header.getContext());
                                return (
                                    <Table.Column
                                        key={header.id}
                                        id={header.id}
                                        isRowHeader={header.id === "name"}
                                        allowsSorting={isSortable}
                                        className={listColumnClass(header.id)}
                                    >
                                        {isSortable
                                            ? ({ sortDirection }) => (
                                                  <SortableColumnHeader direction={sortDirection}>
                                                      {headerContent}
                                                  </SortableColumnHeader>
                                              )
                                            : headerContent}
                                    </Table.Column>
                                );
                            })}
                        </Table.Header>
                        <Table.Body
                            renderEmptyState={() =>
                                isLoading ? null : (
                                    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-muted">
                                        <p className="text-sm">No contacts in this list yet.</p>
                                        <p className="text-xs">
                                            Use the filters below to find and add contacts.
                                        </p>
                                    </div>
                                )
                            }
                        >
                            {isLoading
                                ? Array.from({ length: 5 }).map((_, i) => (
                                      <Table.Row key={`sk-${i}`} id={`sk-${i}`}>
                                          <Table.Cell className="pr-0">
                                              <div className="h-4 w-4 rounded bg-surface-secondary animate-pulse" />
                                          </Table.Cell>
                                          {columns.map((c) => (
                                              <Table.Cell key={c.id}>
                                                  <div className="h-4 w-3/4 rounded bg-surface-secondary animate-pulse" />
                                              </Table.Cell>
                                          ))}
                                      </Table.Row>
                                  ))
                                : table.getRowModel().rows.map((row) => (
                                      <Table.Row key={row.id} id={row.id} className={tableNavRowClassName}>
                                          <Table.Cell className={`pr-0 ${tableNavInteractiveCellClassName}`}>
                                              <Checkbox
                                                  aria-label={`Select ${row.original.name ?? "contact"}`}
                                                  slot="selection"
                                              >
                                                  <Checkbox.Control>
                                                      <Checkbox.Indicator />
                                                  </Checkbox.Control>
                                              </Checkbox>
                                          </Table.Cell>
                                          {row.getVisibleCells().map((cell) => {
                                              const content = flexRender(
                                                  cell.column.columnDef.cell,
                                                  cell.getContext(),
                                              );
                                              const isInteractive = isTableNavInteractiveCell(cell.column.id, [
                                                  "website",
                                                  "status",
                                                  "list_status",
                                                  "reminder",
                                                  "actions",
                                              ]);

                                              return (
                                                  <Table.Cell
                                                      key={cell.id}
                                                      className={cn(
                                                          listColumnClass(cell.column.id),
                                                          isInteractive
                                                              ? tableNavInteractiveCellClassName
                                                              : undefined,
                                                      )}
                                                  >
                                                      {content}
                                                  </Table.Cell>
                                              );
                                          })}
                                      </Table.Row>
                                  ))}
                        </Table.Body>
                    </Table.Content>
                </Table.ScrollContainer>
                <Table.Footer>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <PageSizeSelect value={pageSizeValue} onChange={onPageSizeChange} />
                        <TablePagination
                            page={page}
                            totalPages={totalPages}
                            total={total}
                            pageSize={pageSize}
                            onPageChange={onPageChange}
                            isFetching={isFetching}
                            isLoading={isLoading}
                            label="contacts"
                        />
                    </div>
                </Table.Footer>
            </Table>
        </div>
    );
}
