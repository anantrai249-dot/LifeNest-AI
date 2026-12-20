import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Sparkles, Trash2, Utensils } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Breadcrumbs } from '@/components/common/Breadcrumbs';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { APP_LIMITS } from '@/config/limits';
import { useActiveMember } from '@/context/useActiveMember';
import { useTodayAiUsage } from '@/features/assistant/useAssistantQueries';
import { useAuth } from '@/features/auth/useAuth';
import {
  DIETARY_PREFERENCE_OPTIONS,
  dietPreferenceSchema,
  generateDietRequestSchema,
  type DietPreferenceFormValues,
} from '@/features/diet/dietSchemas';
import {
  useDeleteDietPlan,
  useDietPlans,
  useDietPreference,
  useGenerateDietPlan,
  useSaveDietPreference,
} from '@/features/diet/useDietQueries';
import { formatAllergiesInput } from '@/features/family/familySchemas';
import type { Json } from '@/types/database';

interface MealItem {
  slot: string;
  suggestion: string;
  notes?: string;
}

interface UsdaNutritionItem {
  name: string;
  nutrients: Array<{ name: string; value: number; unit: string }>;
}

function parseNutritionSummary(summary: Json): {
  usdaSourceUsed: boolean;
  nutritionSourceLabel: string;
  usdaItems: UsdaNutritionItem[];
} {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    return {
      usdaSourceUsed: false,
      nutritionSourceLabel: 'Gemini AI Meal Suggestions (USDA Nutrition Reference Unavailable)',
      usdaItems: [],
    };
  }
  const rec = summary as Record<string, Json | undefined>;
  const usdaSourceUsed = rec.usdaSourceUsed === true;
  const label =
    typeof rec.nutritionSourceLabel === 'string' && rec.nutritionSourceLabel.length > 0
      ? rec.nutritionSourceLabel
      : usdaSourceUsed
        ? 'Gemini AI Meal Suggestions + USDA FoodData Central Reference'
        : 'Gemini AI Meal Suggestions (USDA Nutrition Reference Unavailable)';

  const rawItems = Array.isArray(rec.usdaItems) ? rec.usdaItems : [];
  const usdaItems: UsdaNutritionItem[] = rawItems
    .filter((item): item is Record<string, Json | undefined> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((item) => ({
      name: typeof item.name === 'string' ? item.name : 'USDA Food Entry',
      nutrients: Array.isArray(item.nutrients)
        ? item.nutrients
            .filter((n): n is Record<string, Json | undefined> => Boolean(n && typeof n === 'object' && !Array.isArray(n)))
            .map((n) => ({
              name: typeof n.name === 'string' ? n.name : '',
              value: typeof n.value === 'number' ? n.value : 0,
              unit: typeof n.unit === 'string' ? n.unit : '',
            }))
        : [],
    }));

  return { usdaSourceUsed, nutritionSourceLabel: label, usdaItems };
}

function parseMealPlanJson(mealPlan: Json): {
  title: string;
  summary: string;
  meals: MealItem[];
  disclaimer: string;
} {
  if (!mealPlan || typeof mealPlan !== 'object' || Array.isArray(mealPlan)) {
    return { title: 'Meal Suggestions', summary: '', meals: [], disclaimer: '' };
  }

  const record = mealPlan as Record<string, Json | undefined>;
  const rawMeals = Array.isArray(record.meals) ? record.meals : [];
  const meals: MealItem[] = rawMeals
    .filter((m): m is Record<string, Json | undefined> => Boolean(m && typeof m === 'object' && !Array.isArray(m)))
    .map((m) => ({
      slot: typeof m.slot === 'string' ? m.slot : 'Meal',
      suggestion: typeof m.suggestion === 'string' ? m.suggestion : '',
      notes: typeof m.notes === 'string' ? m.notes : undefined,
    }));

  return {
    title: typeof record.title === 'string' ? record.title : 'Meal Suggestions',
    summary: typeof record.summary === 'string' ? record.summary : '',
    meals,
    disclaimer: typeof record.disclaimer === 'string' ? record.disclaimer : '',
  };
}

export function DietPlannerPage() {
  const { isConfigured } = useAuth();
  const { selectedMemberId, selectedMemberLabel } = useActiveMember();

  const prefQuery = useDietPreference(selectedMemberId);
  const savePrefMutation = useSaveDietPreference(selectedMemberId);
  const plansQuery = useDietPlans(selectedMemberId);
  const generateMutation = useGenerateDietPlan(selectedMemberId);
  const deletePlanMutation = useDeleteDietPlan();
  const usageQuery = useTodayAiUsage();

  const [mode, setMode] = useState<'user_requirement' | 'doctor_based'>('user_requirement');
  const [userRequest, setUserRequest] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const prefForm = useForm<DietPreferenceFormValues>({
    resolver: zodResolver(dietPreferenceSchema),
    defaultValues: {
      dietaryPreference: 'Balanced',
      allergiesText: '',
      dislikedFoodsText: '',
      userGoal: '',
      doctorRestrictions: '',
      budget: '',
    },
  });

  useEffect(() => {
    if (prefQuery.data) {
      prefForm.reset({
        dietaryPreference: prefQuery.data.dietary_preference ?? 'Balanced',
        allergiesText: formatAllergiesInput(prefQuery.data.allergies),
        dislikedFoodsText: formatAllergiesInput(prefQuery.data.disliked_foods),
        userGoal: prefQuery.data.user_goal ?? '',
        doctorRestrictions: prefQuery.data.doctor_restrictions ?? '',
        budget: prefQuery.data.budget ?? '',
      });
    }
  }, [prefForm, prefQuery.data]);

  const aiUsedToday = usageQuery.data ?? 0;
  const quotaReached = aiUsedToday >= APP_LIMITS.maxAiRequestsPerAccountPerDay;
  const plans = useMemo(() => plansQuery.data ?? [], [plansQuery.data]);

  const handleSavePreferences = prefForm.handleSubmit(async (values) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      await savePrefMutation.mutateAsync(values);
      setNotice('Dietary preferences saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save dietary preferences.');
    }
  });

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNotice(null);

    const preferences = prefForm.getValues();
    const check = generateDietRequestSchema.safeParse({
      mode,
      userRequest,
      doctorRestrictions: preferences.doctorRestrictions,
    });

    if (!check.success) {
      setErrorMsg(check.error.issues[0]?.message ?? 'Please check your dietary request.');
      return;
    }

    try {
      await generateMutation.mutateAsync({
        mode,
        userRequest: check.data.userRequest,
        preferences,
      });
      setUserRequest('');
      setNotice('Generated new meal suggestions on request.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate diet suggestions.');
    }
  };

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: 'Dashboard', to: '/dashboard' }, { label: 'Diet Planner' }]} />

      <PageHeader
        title="AI Diet Recommendations"
        description="Save dietary preferences and doctor-prescribed restrictions, and request on-demand meal suggestions grounded with USDA nutrition references when available."
        badgeText={`${aiUsedToday} / ${APP_LIMITS.maxAiRequestsPerAccountPerDay} AI calls today · ${selectedMemberLabel}`}
      />

      {!isConfigured && (
        <Alert variant="warning">
          Supabase public keys are not configured in <code>.env.local</code>. Connect your project
          and deploy the <code>generate-diet</code> Edge Function to save preferences and generate AI
          plans.
        </Alert>
      )}

      <Alert variant="info">
        LifeNest AI does not diagnose medical conditions or prescribe therapeutic diets.
        Doctor-prescribed restrictions always override general suggestions; consult a qualified
        healthcare professional or dietitian for disease-specific dietary requirements.
      </Alert>

      {errorMsg && <Alert variant="danger">{errorMsg}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      {/* Dietary Preferences Form */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Dietary Preferences &amp; Doctor Restrictions</CardTitle>
          <CardDescription>
            Preferences are stored per profile and never trigger automatic AI calls.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSavePreferences} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="diet-pref">Dietary preference</Label>
                <Select id="diet-pref" {...prefForm.register('dietaryPreference')}>
                  {DIETARY_PREFERENCE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="diet-budget">Budget preference (optional)</Label>
                <Input
                  id="diet-budget"
                  placeholder="e.g., Modest / everyday home ingredients"
                  {...prefForm.register('budget')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="diet-allergies">Food allergies (comma-separated)</Label>
                <Input
                  id="diet-allergies"
                  placeholder="e.g., Peanuts, Shellfish"
                  {...prefForm.register('allergiesText')}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="diet-disliked">Disliked foods (comma-separated)</Label>
                <Input
                  id="diet-disliked"
                  placeholder="e.g., Bitter gourd, Mushrooms"
                  {...prefForm.register('dislikedFoodsText')}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="diet-goal">Wellness or lifestyle goal (optional)</Label>
              <Input
                id="diet-goal"
                placeholder="e.g., Balanced high-fiber meals for steady energy"
                {...prefForm.register('userGoal')}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="diet-doctor-restrictions">
                Verified doctor-prescribed dietary restrictions (prioritized in all modes)
              </Label>
              <Textarea
                id="diet-doctor-restrictions"
                placeholder="e.g., Low sodium, avoid grapefruit, limit added sugars"
                {...prefForm.register('doctorRestrictions')}
              />
            </div>

            <Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={!isConfigured || savePrefMutation.isPending}
            >
              {savePrefMutation.isPending ? 'Saving...' : 'Save Preferences'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* On-Demand Meal Plan Generator */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-[var(--color-primary-strong)]" aria-hidden="true" />
            <span>Request On-Demand Diet Suggestions</span>
          </CardTitle>
          <CardDescription>
            Choose Doctor-Based Mode (anchored on verified doctor restrictions) or
            User-Requirement Mode.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleGeneratePlan} className="space-y-4">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Diet recommendation mode">
              <Button
                type="button"
                variant={mode === 'user_requirement' ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setMode('user_requirement')}
              >
                User-Requirement Mode
              </Button>
              <Button
                type="button"
                variant={mode === 'doctor_based' ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => setMode('doctor_based')}
              >
                Doctor-Based Mode
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="diet-request">What would you like help planning?</Label>
              <Textarea
                id="diet-request"
                placeholder="e.g., Suggest a simple 1-day vegetarian meal plan using affordable pantry staples."
                value={userRequest}
                onChange={(e) => setUserRequest(e.target.value)}
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={!isConfigured || quotaReached || generateMutation.isPending}
            >
              <Utensils className="h-4 w-4" aria-hidden="true" />
              <span>
                {generateMutation.isPending
                  ? 'Generating...'
                  : quotaReached
                    ? 'Daily AI Limit Reached'
                    : 'Generate Diet Suggestions'}
              </span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Saved Meal Plans */}
      <section aria-label="Generated diet plans" className="space-y-4">
        {plansQuery.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : plans.length === 0 ? (
          <EmptyState
            icon={<Utensils className="h-6 w-6" />}
            title="No diet suggestions generated yet"
            description="Meal suggestions are generated only when you explicitly request them above."
          />
        ) : (
          plans.map((plan) => {
            const parsed = parseMealPlanJson(plan.meal_plan);
            const nutrition = parseNutritionSummary(plan.nutrition_summary);
            return (
              <Card key={plan.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{parsed.title}</CardTitle>
                      <CardDescription>
                        Request: &ldquo;{plan.user_request}&rdquo; ·{' '}
                        {new Date(plan.created_at).toLocaleString()}
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="neutral">Gemini AI Suggestions</Badge>
                      <Badge variant={nutrition.usdaSourceUsed ? 'mint' : 'peach'}>
                        {nutrition.usdaSourceUsed
                          ? 'USDA Reference Verified'
                          : 'USDA Reference Unavailable'}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete ${parsed.title}`}
                        onClick={() => deletePlanMutation.mutate(plan.id)}
                      >
                        <Trash2 className="h-4 w-4 text-[var(--color-danger)]" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {parsed.summary && (
                    <p className="text-[var(--color-text-secondary)]">{parsed.summary}</p>
                  )}

                  {nutrition.usdaSourceUsed && nutrition.usdaItems.length > 0 && (
                    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-secondary)]/40 p-3">
                      <p className="text-xs font-semibold text-[var(--color-primary-strong)]">
                        USDA FoodData Central Reference Nutrients
                      </p>
                      <div className="mt-1.5 space-y-1">
                        {nutrition.usdaItems.map((item, idx) => (
                          <p key={`${item.name}-${idx}`} className="text-xs text-[var(--color-text-primary)]">
                            <span className="font-medium">{item.name}:</span>{' '}
                            {item.nutrients
                              .filter((n) => n.name)
                              .map((n) => `${n.name} ${n.value} ${n.unit}`.trim())
                              .join(' · ')}
                          </p>
                        ))}
                      </div>
                    </div>
                  )}

                  {parsed.meals.length > 0 && (
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {parsed.meals.map((meal, idx) => (
                        <div
                          key={`${meal.slot}-${idx}`}
                          className="rounded-xl border border-[var(--color-border)] bg-[var(--color-background)] p-3"
                        >
                          <p className="font-semibold text-[var(--color-text-primary)]">
                            {meal.slot}
                          </p>
                          <p className="mt-1 text-xs text-[var(--color-text-primary)]">
                            {meal.suggestion}
                          </p>
                          {meal.notes && (
                            <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                              {meal.notes}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {parsed.disclaimer && (
                    <p className="text-xs italic text-[var(--color-text-secondary)]">
                      {parsed.disclaimer}
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </section>
    </div>
  );
}
