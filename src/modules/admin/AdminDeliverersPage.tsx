import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { deliverersService } from '../../services/optional/optionalModulesService';
import { useToast } from '../../app/providers/ToastProvider';
import { createId } from '../../utils/formatters';
import type { Deliverer } from '../../types/domain';
import { Card, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';

export function AdminDeliverersPage() {
  const { showToast } = useToast();
  const [deliverers, setDeliverers] = useState<Deliverer[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [vehicle, setVehicle] = useState('');

  useEffect(() => {
    const unsub = deliverersService.subscribeDeliverers(setDeliverers);
    return () => unsub();
  }, []);

  const handleCreate = async () => {
    if (name.trim().length < 2 || phone.trim().length < 8) {
      showToast({ tone: 'error', title: 'Preencha nome e telefone do entregador' });
      return;
    }
    await deliverersService.saveDeliverer(
      {
        id: createId('deliv'),
        name: name.trim(),
        phone: phone.trim(),
        vehicle: vehicle.trim() || 'Moto',
        active: true,
      },
      true
    );
    setName('');
    setPhone('');
    setVehicle('');
    setOpen(false);
    showToast({ tone: 'success', title: 'Entregador cadastrado' });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Entregadores</h1>
          <p className="text-sm text-zinc-500">Módulo opcional de gestão de equipe de entrega.</p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="w-4 h-4" />
          Novo entregador
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {deliverers.map((d) => (
          <Card key={d.id} padding="sm" className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm">{d.name}</span>
                <Badge tone={d.active ? 'success' : 'neutral'}>
                  {d.active ? 'Ativo' : 'Inativo'}
                </Badge>
              </div>
              <p className="text-xs text-zinc-500 font-mono-tabular mt-0.5">
                {d.phone} · {d.vehicle}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => void deliverersService.saveDeliverer({ ...d, active: !d.active }, false)}
              >
                {d.active ? 'Desativar' : 'Ativar'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void deliverersService.deleteDeliverer(d.id)}
              >
                <Trash2 className="w-4 h-4 text-red-600" />
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Cadastrar Entregador" maxWidthClass="max-w-md">
        <div className="p-6 space-y-4">
          <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} />
          <Input label="Telefone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Input
            label="Veículo"
            value={vehicle}
            onChange={(e) => setVehicle(e.target.value)}
            placeholder="Moto Honda CG 160"
          />
          <Button className="w-full" onClick={() => void handleCreate()}>
            Salvar
          </Button>
        </div>
      </Modal>
    </div>
  );
}
