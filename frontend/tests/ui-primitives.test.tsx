import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { CalendarDays } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Calendar, DatePicker } from '@/components/ui/calendar';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { getAppointmentStatusMeta } from '@/lib/format';

describe('reusable shadcn/ui primitives', () => {
  it('renders Card, Table, Badge, StatusBadge, Alert, EmptyState, Skeleton, and Separator', () => {
    const confirmedMeta = getAppointmentStatusMeta('CONFIRMED');
    render(
      <div>
        <Card>
          <CardHeader>
            <CardTitle>Appointments</CardTitle>
            <CardDescription>Upcoming clinic visits</CardDescription>
          </CardHeader>
          <CardContent>
            <Alert variant="info">
              <AlertTitle>Queue Active</AlertTitle>
              <AlertDescription>Live estimates update automatically.</AlertDescription>
            </Alert>
            <Separator className="my-3" />
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Patient</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>Rahul Kumar</TableCell>
                  <TableCell>
                    <StatusBadge meta={confirmedMeta} />
                    <Badge variant="navy" className="ml-2">
                      Token #1
                    </Badge>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <Skeleton className="mt-3 h-4 w-24" />
          </CardContent>
        </Card>
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" />}
          title="No archived records"
          description="Past consultations will appear here."
          action={<Button size="sm">Find Doctors</Button>}
        />
      </div>,
    );

    expect(screen.getByText('Appointments')).toBeInTheDocument();
    expect(screen.getByText('Queue Active')).toBeInTheDocument();
    expect(screen.getByText('Rahul Kumar')).toBeInTheDocument();
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByText('Token #1')).toBeInTheDocument();
    expect(screen.getByText('No archived records')).toBeInTheDocument();
  });

  it('renders FormField with Input, Textarea, Checkbox, RadioGroup, and Tabs interaction', () => {
    const onCheckedChange = vi.fn();
    const onValueChange = vi.fn();

    render(
      <div>
        <FormField label="Reason for visit" htmlFor="reason" required error="Please add details">
          <Input id="reason" aria-invalid="true" placeholder="Fever / Checkup" />
        </FormField>
        <Textarea placeholder="Additional notes" />
        <Checkbox aria-label="Accept terms" onCheckedChange={onCheckedChange} />
        <RadioGroup defaultValue="opd" onValueChange={onValueChange}>
          <label className="flex items-center gap-2">
            <RadioGroupItem value="opd" />
            OPD Visit
          </label>
          <label className="flex items-center gap-2">
            <RadioGroupItem value="followup" />
            Follow-up
          </label>
        </RadioGroup>
        <Tabs defaultValue="upcoming">
          <TabsList>
            <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
            <TabsTrigger value="past">Past</TabsTrigger>
          </TabsList>
          <TabsContent value="upcoming">Upcoming list</TabsContent>
          <TabsContent value="past">Past list</TabsContent>
        </Tabs>
      </div>,
    );

    expect(screen.getByText('Please add details')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Accept terms' }));
    expect(onCheckedChange).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('radio', { name: 'Follow-up' }));
    expect(onValueChange).toHaveBeenCalledWith('followup');

    expect(screen.getByText('Upcoming list')).toBeInTheDocument();
  });

  it('opens Dialog, AlertDialog, Sheet, Tooltip, Calendar, and DatePicker', () => {
    const onDateSelect = vi.fn();

    render(
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="sm">Help</Button>
          </TooltipTrigger>
          <TooltipContent>Clinic hours tooltip</TooltipContent>
        </Tooltip>

        <Dialog>
          <DialogTrigger asChild>
            <Button>Open Modal</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reschedule Visit</DialogTitle>
              <DialogDescription>Select another clinic session.</DialogDescription>
            </DialogHeader>
          </DialogContent>
        </Dialog>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive">Cancel Visit</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Confirm Cancellation</AlertDialogTitle>
              <AlertDialogDescription>Refund policy applies.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep</AlertDialogCancel>
              <AlertDialogAction>Proceed</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline">Open Menu</Button>
          </SheetTrigger>
          <SheetContent side="left">
            <SheetHeader>
              <SheetTitle>Navigation</SheetTitle>
              <SheetDescription>Portal links</SheetDescription>
            </SheetHeader>
          </SheetContent>
        </Sheet>

        <Select defaultValue="cardiology">
          <SelectTrigger aria-label="Specialty">
            <SelectValue placeholder="Choose specialty" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="cardiology">Cardiology</SelectItem>
            <SelectItem value="neurology">Neurology</SelectItem>
          </SelectContent>
        </Select>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost">Account Actions</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>View Profile</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Calendar value="2026-12-20" onChange={onDateSelect} />
        <DatePicker value="2026-12-20" onChange={onDateSelect} />
      </TooltipProvider>,
    );

    expect(screen.getByRole('combobox', { name: 'Specialty' })).toHaveTextContent('Cardiology');
    expect(screen.getByRole('button', { name: 'Account Actions' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open Modal' }));
    expect(screen.getByText('Reschedule Visit')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Visit' }));
    expect(screen.getByText('Confirm Cancellation')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));

    fireEvent.click(screen.getByRole('button', { name: 'Open Menu' }));
    expect(screen.getByText('Navigation')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close panel' }));

    fireEvent.click(screen.getByRole('button', { name: '2026-12-21' }));
    expect(onDateSelect).toHaveBeenCalledWith('2026-12-21');
  });
});
